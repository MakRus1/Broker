#include <chrono>
#include <platform/calendar_date.hpp>
#include <registry/station_reads.hpp>
#include <registry/transportation_query.hpp>
#include <userver/engine/multi_consumer_event.hpp>
#include <userver/engine/single_consumer_event.hpp>
#include <userver/engine/task/cancel.hpp>
#include <userver/utest/utest.hpp>
#include <userver/utils/boost_uuid4.hpp>

namespace pg = userver::storages::postgres;

namespace logistics::transportation_registry_query {
namespace {
const auto kOrganization =
    userver::utils::BoostUuidFromString("00000000-0000-0000-0000-000000000001");

using transportation_registry::StationReads;
const StationReads::Key kPage{kOrganization, "destination_station", std::nullopt, 50};

UTEST(StationReads, SamePageSharesOnlyRunningQuery) {
    StationReads reads;
    userver::engine::SingleConsumerEvent started;
    userver::engine::MultiConsumerEvent finish;
    int calls = 0;
    auto first = userver::utils::Async("first", [&] {
        return reads.Read(kPage, [&] {
            ++calls;
            started.Send();
            finish.Wait();
            return StationReads::Rows{{"1", "Москва"}};
        });
    });
    ASSERT_TRUE(started.WaitForEventFor(std::chrono::seconds{2}));
    auto next = [&] {
        ++calls;
        return StationReads::Rows{{"1", "Омск"}};
    };
    // В однопоточном UTEST первое чтение продолжится после перехода второго к ожиданию.
    auto release = userver::utils::Async("release", [&] { finish.Send(); });
    const auto joined = reads.Read(kPage, next);
    release.Get();
    EXPECT_EQ(first.Get().at(0).Label, "Москва");
    EXPECT_EQ(joined.at(0).Label, "Москва");
    EXPECT_EQ(calls, 1);
    EXPECT_EQ(reads.Read(kPage, next).at(0).Label, "Омск");
    EXPECT_EQ(calls, 2);
}

UTEST(StationReads, FailureReachesBothReadersAndAllowsRetry) {
    StationReads reads;
    userver::engine::SingleConsumerEvent started;
    userver::engine::MultiConsumerEvent finish;
    auto first = userver::utils::Async("failure", [&] {
        return reads.Read(kPage, [&]() -> StationReads::Rows {
            started.Send();
            finish.Wait();
            throw std::runtime_error("Ошибка чтения");
        });
    });
    ASSERT_TRUE(started.WaitForEventFor(std::chrono::seconds{2}));
    auto release = userver::utils::Async("release", [&] { finish.Send(); });
    auto success = [] { return StationReads::Rows{}; };
    EXPECT_THROW(reads.Read(kPage, success), std::runtime_error);
    release.Get();
    EXPECT_THROW(first.Get(), std::runtime_error);
    EXPECT_TRUE(reads.Read(kPage, success).empty());
}

UTEST(StationReads, CancelledWaiterLeavesOtherReadersRunning) {
    StationReads reads;
    userver::engine::SingleConsumerEvent started;
    userver::engine::MultiConsumerEvent finish;
    auto first = userver::utils::Async("first", [&] {
        return reads.Read(kPage, [&] {
            started.Send();
            finish.Wait();
            return StationReads::Rows{{"1", "Москва"}};
        });
    });
    ASSERT_TRUE(started.WaitForEventFor(std::chrono::seconds{2}));
    userver::engine::SingleConsumerEvent joining;
    auto waiter = userver::utils::Async("cancel", [&] {
        joining.Send();
        auto other = [] { return StationReads::Rows{}; };
        EXPECT_THROW(reads.Read(kPage, other), userver::engine::WaitInterruptedException);
    });
    ASSERT_TRUE(joining.WaitForEventFor(std::chrono::seconds{2}));
    waiter.RequestCancel();
    waiter.Get();
    finish.Send();
    EXPECT_EQ(first.Get().at(0).Label, "Москва");
}

UTEST(StationReads, LastReaderCancelsActiveLoadAndAllowsFreshRead) {
    using namespace std::chrono_literals;
    StationReads reads;
    userver::engine::SingleConsumerEvent started;
    userver::engine::SingleConsumerEvent stopped;
    userver::engine::SingleConsumerEvent blocked;
    auto reader = userver::utils::Async("only-reader", [&] {
        auto load = [&] {
            started.Send();
            // Предохранитель для ошибочной реализации. В норме ожидание прерывает отмена.
            if (!blocked.WaitForEventFor(5s) && userver::engine::current_task::ShouldCancel())
                stopped.Send();
            return StationReads::Rows{};
        };
        EXPECT_THROW(reads.Read(kPage, load), userver::engine::WaitInterruptedException);
    });
    ASSERT_TRUE(started.WaitForEventFor(2s));
    reader.RequestCancel();
    reader.WaitFor(2s);
    ASSERT_TRUE(reader.IsFinished());
    reader.Get();
    ASSERT_TRUE(stopped.WaitForEventFor(2s));

    const auto fresh = reads.Read(kPage, [] { return StationReads::Rows{{"1", "Омск"}}; });
    EXPECT_EQ(fresh.at(0).Label, "Омск");
}

UTEST(StationReads, EachKeyPartSeparatesRunningQueries) {
    StationReads reads;
    const auto other = userver::utils::BoostUuidFromString("00000000-0000-0000-0000-000000000002");
    const std::vector<StationReads::Key> keys{
        {other, "destination_station", std::nullopt, 50},
        {kOrganization, "origin_station", std::nullopt, 50},
        {kOrganization, "destination_station", userver::utils::ToString(other), 50},
        {kOrganization, "destination_station", std::nullopt, 1},
    };
    for (const auto& key : keys) {
        userver::engine::SingleConsumerEvent started;
        userver::engine::MultiConsumerEvent finish;
        auto first = userver::utils::Async("first", [&] {
            return reads.Read(kPage, [&] {
                started.Send();
                finish.Wait();
                return StationReads::Rows{};
            });
        });
        ASSERT_TRUE(started.WaitForEventFor(std::chrono::seconds{2}));
        auto release = userver::utils::Async("release", [&] { finish.Send(); });
        const auto rows = reads.Read(key, [] { return StationReads::Rows{{"2", "Новая"}}; });
        release.Get();
        EXPECT_EQ(rows.size(), 1);
        EXPECT_TRUE(first.Get().empty());
    }
}

std::string Statement(const registry::BuiltQuery& query) {
    return std::string{query.Statement.GetStatementView()};
}

UTEST(RegistryQuery, MissingFiltersProduceOnlyOrganizationAndLimit) {
    const models::ListTransportationsRequest request;
    const auto query = platform::registry::BuildPage(kRegistry, request, kOrganization);
    const auto sql = Statement(query);
    EXPECT_EQ(query.Parameters.Size(), 2);
    EXPECT_NE(sql.find("WHERE transportations.organization_id = $1::UUID"), std::string::npos);
    EXPECT_NE(sql.find("ORDER BY transportations.id ASC\nLIMIT $2::INTEGER"), std::string::npos);
    EXPECT_EQ(sql.find("CASE"), std::string::npos);
    EXPECT_EQ(sql.find(" IS NULL"), std::string::npos);
}

UTEST(RegistryQuery, ValuesNeverBecomeSqlText) {
    models::ListTransportationsRequest request;
    const std::string unsafe = "' OR 1=1 --";
    request.filters = std::vector<models::RegistryFilter>{
        {.field = "container_number", .query = unsafe},
        {.field = "hazardous", .values = std::vector<std::string>{"false"}},
        {.field = "container_type", .values = std::vector<std::string>{}},
    };
    const auto query = platform::registry::BuildPage(kRegistry, request, kOrganization);
    const auto sql = Statement(query);
    EXPECT_EQ(query.Parameters.Size(), 4);
    EXPECT_EQ(sql.find(unsafe), std::string::npos);
    EXPECT_EQ(sql.find(userver::utils::ToString(kOrganization)), std::string::npos);
    EXPECT_NE(sql.find("LIKE $2::TEXT"), std::string::npos);
    EXPECT_NE(sql.find("hazardous = ANY($3::BOOLEAN[])"), std::string::npos);
    EXPECT_NE(sql.find("FALSE"), std::string::npos);
}

UTEST(RegistryQuery, TextFieldsIgnoreCaseAndCodesStayExact) {
    models::ListTransportationsRequest request;
    request.filters = std::vector<models::RegistryFilter>{
        {.field = "container_number", .values = std::vector<std::string>{"MSCU1"}},
        {.field = "container_ownership", .values = std::vector<std::string>{"SOC"}},
    };
    const auto sql = Statement(platform::registry::BuildPage(kRegistry, request, kOrganization));
    EXPECT_NE(sql.find("lower(COALESCE(transportations.container_number, '') COLLATE "
                       "\"und-x-icu\") COLLATE public.registry_number_order = ANY($2::TEXT[])"),
        std::string::npos);
    EXPECT_NE(sql.find("COALESCE(transportations.container_ownership, '') COLLATE \"C\" = "
                       "ANY($3::TEXT[])"),
        std::string::npos);
    EXPECT_EQ(sql.find("lower(lower("), std::string::npos);
}

enum class NumberOp { kEq, kLe, kBetween };

std::string_view EnumValue(NumberOp op) {
    switch (op) {
    case NumberOp::kEq:
        return "eq";
    case NumberOp::kLe:
        return "le";
    case NumberOp::kBetween:
        return "between";
    }
    return "";
}

struct NumberCondition {
    NumberOp op{};
    std::int64_t value{};
    std::optional<std::int64_t> to{};
};

UTEST(RegistryQuery, NumberConditionsUseFixedOperatorsAndParameters) {
    const registry::RegistryField amount{
        .Name = "total_minor", .Kind = registry::FieldKind::Number, .Column = "total_minor"};
    const std::array<registry::FieldDefinition, 1> fields{
        registry::Field<std::int64_t>{"total_minor", "total_minor"}};
    registry::QueryBuilder builder{
        sql::kListTransportations, registry::OrderBy(fields, "total_minor"), false};
    registry::WhereNumber(builder, amount, NumberCondition{.op = NumberOp::kLe, .value = 500});
    registry::WhereNumber(
        builder, amount, NumberCondition{.op = NumberOp::kBetween, .value = 1, .to = 9});
    const auto sql = Statement(std::move(builder).Build(51));
    EXPECT_NE(sql.find("total_minor <= $1::BIGINT"), std::string::npos);
    EXPECT_NE(sql.find("total_minor >= $2::BIGINT"), std::string::npos);
    EXPECT_NE(sql.find("total_minor <= $3::BIGINT"), std::string::npos);

    registry::QueryBuilder invalid{
        sql::kListTransportations, registry::OrderBy(fields, "total_minor"), false};
    EXPECT_THROW(registry::WhereNumber(invalid, amount,
                     NumberCondition{.op = NumberOp::kBetween, .value = 9, .to = 1}),
        registry::FilterError);
    EXPECT_THROW(registry::WhereNumber(
                     invalid, amount, NumberCondition{.op = NumberOp::kBetween, .value = 1}),
        registry::FilterError);
    EXPECT_THROW(registry::WhereNumber(
                     invalid, amount, NumberCondition{.op = NumberOp::kEq, .value = 1, .to = 2}),
        registry::FilterError);
}

struct MoneyCondition {
    std::optional<std::string> currency{};
    std::optional<NumberCondition> number{};
};

UTEST(RegistryQuery, MoneyConditionsAreAlternativesWithCurrency) {
    const std::array<registry::RegistryField, 3> registry_fields{{
        {.Name = "id",
            .Kind = registry::FieldKind::Ref,
            .Column = "id",
            .Visible = false,
            .Identity = true},
        {.Name = "currency", .Kind = registry::FieldKind::Code, .Column = "currency"},
        {.Name = "total_minor",
            .Kind = registry::FieldKind::Money,
            .Column = "total_minor",
            .Scale = 2,
            .CurrencyField = "currency"},
    }};
    const auto& amount = registry::FindField(registry_fields, "total_minor");
    registry::QueryBuilder builder{sql::kListTransportations,
        registry::RegistryOrderBy(registry_fields, "total_minor"), false};
    const std::vector<MoneyCondition> conditions{
        {.currency = "RUB", .number = NumberCondition{.op = NumberOp::kLe, .value = 500}},
        {.currency = "USD"},
        {.number = NumberCondition{.op = NumberOp::kBetween, .value = 1, .to = 9}},
    };
    registry::WhereMoney(builder, registry_fields, amount, conditions);
    const auto sql = Statement(std::move(builder).Build(51));
    EXPECT_NE(sql.find("((currency = $1::TEXT\n  AND total_minor <= $2::BIGINT) OR "
                       "(currency = $3::TEXT) OR "
                       "(total_minor >= $4::BIGINT\n  AND total_minor <= $5::BIGINT))"),
        std::string::npos)
        << sql;

    registry::QueryBuilder invalid{sql::kListTransportations,
        registry::RegistryOrderBy(registry_fields, "total_minor"), false};
    EXPECT_THROW(registry::WhereMoney(invalid, registry_fields, amount,
                     std::vector<MoneyCondition>{MoneyCondition{}}),
        registry::FilterError);
}

UTEST(RegistryQuery, CodesSortInDeclaredOrderWithNumericCursor) {
    static constexpr std::array<std::string_view, 3> kCodes{"income", "both", "expense"};
    const std::array<registry::RegistryField, 2> fields{{
        {.Name = "id",
            .Kind = registry::FieldKind::Ref,
            .Column = "id",
            .Visible = false,
            .Identity = true},
        {.Name = "direction",
            .Kind = registry::FieldKind::Code,
            .Column = "direction",
            .Codes = kCodes},
    }};
    const auto order = registry::RegistryOrderBy(fields, "direction");
    EXPECT_EQ(order.Expression,
        "COALESCE(array_position(ARRAY['income', 'both', 'expense']::TEXT[], (direction)::TEXT), "
        "4)::BIGINT");
    EXPECT_EQ(order.CursorType, registry::CursorKeyType::Int64);
    registry::QueryBuilder builder{
        pg::Query{"SELECT {sort_key} FROM t WHERE {where} ORDER BY {order_by} LIMIT {limit}"},
        order, false};
    const auto sql = Statement(std::move(builder).Build(10));
    EXPECT_NE(sql.find("SELECT (COALESCE(array_position("), std::string::npos);
    EXPECT_NE(sql.find(")::BIGINT)::TEXT FROM t"), std::string::npos);
}

UTEST(RegistryQuery, DescendingCursorUsesSameExpressionAsOrdering) {
    models::ListTransportationsRequest request;
    request.sort = "container_number";
    request.descending = true;
    request.cursor =
        models::RegistryCursor{.id = kOrganization, .scope = "scope", .text_value = "mscu"};
    const auto query = platform::registry::BuildPage(kRegistry, request, kOrganization);
    const auto sql = Statement(query);
    EXPECT_EQ(query.Parameters.Size(), 4);
    EXPECT_NE(
        sql.find(
            "(lower(COALESCE(transportations.container_number, '') COLLATE \"und-x-icu\") COLLATE "
            "public.registry_number_order, transportations.id) < "
            "($2::TEXT, $3::UUID)"),
        std::string::npos);
    EXPECT_NE(sql.find("ORDER BY lower(COALESCE(transportations.container_number, '') COLLATE "
                       "\"und-x-icu\") COLLATE "
                       "public.registry_number_order DESC, transportations.id DESC"),
        std::string::npos);
}

UTEST(RegistryQuery, RegisteringFieldEnablesOrderingWithoutSwitch) {
    constexpr registry::Field<std::string> ownership{
        "container_ownership", "COALESCE(container_ownership, '') COLLATE \"C\""};
    const std::array<registry::FieldDefinition, 1> fields{ownership};
    registry::QueryBuilder builder{
        sql::kListTransportations, registry::OrderBy(fields, "container_ownership"), false};
    builder.WhereEqual(registry_fields::kOrganization, kOrganization);
    builder.WhereEqual(ownership, std::optional<std::string>{"SOC"});
    const auto query = std::move(builder).Build(51);
    const auto sql = Statement(query);
    EXPECT_NE(
        sql.find("COALESCE(container_ownership, '') COLLATE \"C\" = $2::TEXT"), std::string::npos);
    EXPECT_NE(sql.find("ORDER BY COALESCE(container_ownership, '') COLLATE \"C\" ASC, id ASC"),
        std::string::npos);
    EXPECT_EQ(sql.find("WITH registry"), std::string::npos);
    EXPECT_EQ(sql.find("{where}"), std::string::npos);
}

UTEST(RegistryQuery, RejectsUnregisteredSort) {
    EXPECT_THROW(
        registry::RegistryOrderBy(registry_fields::kFields, "id; DROP TABLE transportations"),
        std::logic_error);
}

UTEST(RegistryQuery, RejectsMissingOrRepeatedTemplateSlots) {
    const auto order = registry::RegistryOrderBy(registry_fields::kFields, "id");
    EXPECT_THROW(
        (registry::QueryBuilder{pg::Query{"SELECT {sort_key} LIMIT {limit}"}, order, false}),
        std::logic_error);
    EXPECT_THROW(
        (registry::QueryBuilder{
            pg::Query{
                "SELECT {sort_key} WHERE {where} OR {where} ORDER BY {order_by} LIMIT {limit}"},
            order, false}),
        std::logic_error);
}

UTEST(RegistryQuery, DateRangeAndCursorRemainNativeDate) {
    using Date = userver::utils::datetime::Date;
    constexpr registry::Field<Date> date{"shipment_date", "shipment_date"};
    const std::array<registry::FieldDefinition, 1> fields{date};
    const pg::Query selection{"SELECT {sort_key}, {date_key} FROM shipments WHERE {where} ORDER BY "
                              "{order_by} LIMIT {limit}"};
    registry::QueryBuilder builder{selection, registry::OrderBy(fields, "shipment_date"), true};
    builder.WhereEqual(registry_fields::kOrganization, kOrganization);
    builder.WhereAtLeast(date, std::optional{Date{2026, 1, 1}});
    builder.WhereAtMost(date, std::optional{Date{2026, 12, 31}});
    builder.After(std::optional{kOrganization}, Date{2026, 10, 27});
    const auto query = std::move(builder).Build(51);
    const auto sql = Statement(query);
    EXPECT_NE(sql.find("shipment_date >= $2::DATE"), std::string::npos);
    EXPECT_NE(sql.find("shipment_date <= $3::DATE"), std::string::npos);
    EXPECT_NE(sql.find("(shipment_date, id) < ($4::DATE, $5::UUID)"), std::string::npos);
    EXPECT_NE(sql.find("ORDER BY shipment_date DESC, id DESC"), std::string::npos);
    EXPECT_NE(sql.find("SELECT '' COLLATE \"C\", shipment_date"), std::string::npos);
}

UTEST(RegistryQuery, FilterAndOrderCanUseDifferentRepresentationsOfSameField) {
    constexpr auto archived = registry::Field<bool>{"archived", "archived"}.SortedAs(
        "CASE WHEN archived THEN '1' ELSE '0' END");
    const std::array<registry::FieldDefinition, 1> fields{archived};
    registry::QueryBuilder builder{
        sql::kListTransportations, registry::OrderBy(fields, "archived"), false};
    builder.WhereEqual(archived, false);
    const auto sql = Statement(std::move(builder).Build(51));
    EXPECT_NE(sql.find("WHERE archived = $1::BOOLEAN"), std::string::npos);
    EXPECT_NE(sql.find("ORDER BY CASE WHEN archived THEN '1' ELSE '0' END ASC, id ASC"),
        std::string::npos);
}

UTEST(RegistryQuery, TextIdentityIsUsedForCursorAndTieBreaker) {
    constexpr registry::Field<std::string> subject{"subject", "subject", true};
    constexpr registry::Field<std::string> name{"name", "lower(name) COLLATE \"C\""};
    const std::array<registry::FieldDefinition, 2> fields{subject, name};
    registry::QueryBuilder builder{
        sql::kListTransportations, registry::OrderBy(fields, "name"), false, subject};
    builder.After(std::optional<std::string>{"external-subject"}, std::string{"alpha"});
    const auto sql = Statement(std::move(builder).Build(51));
    EXPECT_NE(
        sql.find("(lower(name) COLLATE \"C\", subject) > ($1::TEXT, $2::TEXT)"), std::string::npos);
    EXPECT_NE(sql.find("ORDER BY lower(name) COLLATE \"C\" ASC, subject ASC"), std::string::npos);
    EXPECT_EQ(sql.find("::UUID"), std::string::npos);
}

UTEST(RegistryQuery, DateSortedAsTextUsesTextCursorProjection) {
    using Date = userver::utils::datetime::Date;
    constexpr auto date = registry::Field<Date>{"date", "shipment_date"}.SortedAs(
        "to_char(shipment_date, 'YYYY-MM')");
    const std::array<registry::FieldDefinition, 1> fields{date};
    const auto order = registry::OrderBy(fields, "date");
    EXPECT_EQ(order.CursorType, registry::CursorKeyType::Text);
    const pg::Query selection{"SELECT {sort_key}, {date_key} FROM shipments WHERE {where} "
                              "ORDER BY {order_by} LIMIT {limit}"};
    registry::QueryBuilder builder{selection, order, false};
    builder.After(std::optional{kOrganization}, std::string{"2026-10"});
    const auto sql = Statement(std::move(builder).Build(51));
    EXPECT_NE(sql.find("SELECT to_char(shipment_date, 'YYYY-MM'), NULL::DATE"), std::string::npos);
    EXPECT_NE(sql.find("($1::TEXT, $2::UUID)"), std::string::npos);
}

UTEST(RegistryQuery, RelatedCollectionReusesParametersAndNativeDates) {
    using Date = userver::utils::datetime::Date;
    constexpr registry::RegistryField eta{.Name = "eta",
        .Kind = registry::FieldKind::Date,
        .Column = "(segment.document #>> '{rail,eta}')::DATE",
        .Sortable = false};
    const std::array fields{eta};
    registry::QueryBuilder query{sql::kListTransportations,
        registry::RegistryOrderBy(registry_fields::kFields, "id"), false};
    query.WhereEqual(registry_fields::kOrganization, kOrganization);
    query.WhereExists(
        pg::Query{"SELECT 1 FROM segments AS segment WHERE {where}"}, [&](auto& nested) {
            registry::ApplyFilters(nested, fields,
                std::optional{std::vector<models::RegistryFilter>{
                    {.date_from = Date{2026, 10, 1}, .field = "eta"}}});
        });
    const auto result = std::move(query).Build(51);
    EXPECT_EQ(result.Parameters.Size(), 3);
    EXPECT_NE(Statement(result).find("EXISTS (SELECT 1 FROM segments AS segment WHERE "
                                     "(segment.document #>> '{rail,eta}')::DATE >= $2::DATE)"),
        std::string::npos);
}

}  // namespace
}  // namespace logistics::transportation_registry_query

UTEST(RegistryQuery, CursorInheritsTheSortCollation) {
    namespace registry = platform::registry;
    constexpr registry::Field<std::string> number{
        "number", "lower(number) COLLATE public.registry_number_order"};
    const userver::storages::postgres::Query selection{
        "SELECT {sort_key} FROM shipments WHERE {where} ORDER BY {order_by} LIMIT {limit}"};
    registry::QueryBuilder query{selection,
        registry::OrderBy(std::array<registry::FieldDefinition, 1>{number}, "number"), false};
    query.After(
        std::optional{userver::utils::BoostUuidFromString("11111111-1111-4111-8111-111111111111")},
        std::string{"s-2"});
    const auto built = std::move(query).Build(10);
    const auto sql = built.Statement.GetStatementView();
    EXPECT_NE(
        sql.find("(lower(number) COLLATE public.registry_number_order, id) > ($1::TEXT, $2::UUID)"),
        std::string::npos);
    EXPECT_EQ(sql.find("COLLATE \"C\""), std::string::npos);
}

UTEST(RegistryCursor, NumericTypesAndBounds) {
    using namespace platform::registry;
    static_assert(kCursorKeyType<std::int32_t> == CursorKeyType::Int32);
    static_assert(kCursorKeyType<std::int64_t> == CursorKeyType::Int64);
    EXPECT_NO_THROW(ValidateCursorKey(CursorKeyType::Int32, "2147483647"));
    EXPECT_NO_THROW(ValidateCursorKey(CursorKeyType::Int32, "-2147483648"));
    EXPECT_NO_THROW(ValidateCursorKey(CursorKeyType::Int64, "9223372036854775807"));
    EXPECT_NO_THROW(ValidateCursorKey(CursorKeyType::Int64, "-9223372036854775808"));
    EXPECT_NO_THROW(ValidateCursorKey(CursorKeyType::Text, "arbitrary text"));
    for (const auto value : {"", "12x", "1.5", " 12", "9223372036854775808"})
        EXPECT_THROW(
            ValidateCursorKey(CursorKeyType::Int64, value), platform::http::HandlerError<400>);
    for (const auto value : {"2147483648", "-2147483649"})
        EXPECT_THROW(
            ValidateCursorKey(CursorKeyType::Int32, value), platform::http::HandlerError<400>);
}

UTEST(RegistryReads, FullRequestAndVisibility) {
    using namespace logistics;
    using namespace transportation_registry_query;
    using Reads = platform::registry::FilterReads;
    models::FilterValuesRequest request;
    request.field = "customer_id";
    const auto key = Reads::MakeKey(kRegistry, request, kOrganization, "team-a");
    const auto different = [&](const auto& other) { return key < other || other < key; };
    EXPECT_FALSE(different(Reads::MakeKey(kRegistry, request, kOrganization, "team-a")));
    EXPECT_TRUE(different(Reads::MakeKey(kRegistry, request, kOrganization, "team-b")));
    const auto second = kRegistry;
    EXPECT_TRUE(different(Reads::MakeKey(second, request, kOrganization, "team-a")));
    const auto check = [&](auto change) {
        auto copy = request;
        change(copy);
        EXPECT_TRUE(different(Reads::MakeKey(kRegistry, copy, kOrganization, "team-a")));
    };
    check([](auto& r) { r.after = "next"; });
    check([](auto& r) { ++r.limit; });
    check([](auto& r) { r.registry.descending = !r.registry.descending; });
    check([](auto& r) { r.query = "Москва"; });
    check([](auto& r) { r.candidates = std::vector<std::string>{"1"}; });
    check([](auto& r) { r.scope = models::FilterValuesScope::Route; });
    check([](auto& r) { ++r.group; });
    check([](auto& r) {
        r.registry.filters =
            std::vector<models::RegistryFilter>{{.field = "container_number", .query = "abc"}};
    });
}

UTEST(RegistryReads, IncompleteVisibilityRunsDirectly) {
    using namespace logistics::transportation_registry_query;
    using Reads = platform::registry::FilterReads;
    Reads reads;
    logistics::models::FilterValuesRequest request;
    request.field = "customer_id";
    int calls = 0;
    auto load = [&] {
        ++calls;
        return Reads::Rows{};
    };
    auto joined = [] { ADD_FAILURE() << "Нет полной области доступа"; };
    EXPECT_TRUE(reads.ReadValues(kRegistry, request, kOrganization, "", load, joined).empty());
    EXPECT_TRUE(reads.ReadValues(kRegistry, request, {}, "team", load, joined).empty());
    EXPECT_EQ(calls, 2);
}

#include <platform/registry_read.hpp>

UTEST(RegistryReads, StandardReaderChecksBeforeDatabaseAccess) {
    using namespace logistics;
    using namespace transportation_registry_query;
    using Result = models::RegistryFilterValues;
    platform::registry::FilterReads reads;
    models::FilterValuesRequest request;
    const pg::ClusterPtr cluster;
    const auto fields = platform::registry::ReadFilterValues<Result>(
        cluster, kRegistry, request, kOrganization, &reads, "organization");
    EXPECT_FALSE(fields.fields.empty());
    EXPECT_EQ(fields.fields.size(),
        platform::registry::ReadFilterValues<Result>(cluster, kRegistry, request, kOrganization)
            .fields.size());
    request.field = "unknown_field";
    EXPECT_THROW(platform::registry::ReadFilterValues<Result>(
                     cluster, kRegistry, request, kOrganization, &reads, "organization"),
        platform::http::HandlerError<400>);
}
