#pragma once
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry_filter_reads.hpp>
#include <platform/registry_page.hpp>
#include <platform/registry_query.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace platform::registry {

inline pg::ResultSet ExecuteWithCustomPlan(pg::Transaction& transaction, const BuiltQuery& query) {
    // SET LOCAL ограничивает выбор плана текущей транзакцией.
    static const pg::Query plan{"SET LOCAL plan_cache_mode = 'force_custom_plan';",
        pg::Query::NameLiteral("registry_plan"), pg::Query::LogMode::kNameOnly};
    transaction.Execute(plan);
    return transaction.Execute(query.Statement, query.Parameters);
}

template <typename Row, typename Cursor> struct Page {
    std::vector<Row> Rows;
    std::optional<Cursor> NextCursor;
};

// Страница реестра целиком: проверка курсора, сборка запроса, чтение и курсор следующей
// страницы. Транзакция внутри нужна только для SET LOCAL и наружу не выходит.
// Ошибка фильтра превращается в 400 invalid_filter.
template <typename Row, typename Registry, typename Request, typename Context, typename GetId>
    requires PageRegistry<Registry, Request, Context>
auto ReadPage(const pg::ClusterPtr& cluster, const Registry& registry, const Request& request,
    const Context& context, GetId get_id) {
    using Cursor = typename std::remove_cvref_t<decltype(request.cursor)>::value_type;
    try {
        const auto scope = CursorScope(request, context);
        const auto order = RegistryOrderBy(registry.Fields, SortName(request.sort));
        bool date_sort = false;
        if constexpr (requires(const Row& row) { row.DateKey; })
            date_sort = order.CursorType == CursorKeyType::Date;
        if constexpr (requires { request.after; }) {
            if (request.after.has_value() &&
                (request.cursor.has_value() || !order.ById || request.descending))
                throw platform::http::HandlerError<400>{
                    "invalid_cursor", "Для выбранной сортировки используйте cursor"};
        }
        ValidateListCursor(request.cursor, scope, date_sort);

        const auto query = BuildPage(registry, request, context);
        auto transaction = cluster->Begin(pg::ClusterHostType::kMaster, db::kReadOnlySnapshot);
        auto rows = ExecuteWithCustomPlan(transaction, query)
                        .template AsContainer<std::vector<Row>>(pg::kRowTag);
        transaction.Commit();
        auto next = FinishListPage<Cursor>(rows, request.limit, scope, get_id, date_sort);
        return Page<Row, Cursor>{.Rows = std::move(rows), .NextCursor = std::move(next)};
    } catch (const FilterError& error) {
        throw platform::http::HandlerError<400>{"invalid_filter", error.what()};
    }
}

// Значения фильтра реестра: описание полей, а при выбранном поле ещё и страница значений.
// Ошибка фильтра превращается в 400 invalid_filter.
template <typename Result, typename Request, typename Context, typename ValuesRequest>
Result ReadFilterValues(const pg::ClusterPtr& cluster, const Definition<Request, Context>& registry,
    const ValuesRequest& request, const Context& context, FilterReads* reads = nullptr,
    std::string_view visibility = {}) {
    using Field = typename decltype(Result::fields)::value_type;
    try {
        Result result;
        result.fields = DescribeFields<Field>(registry.Fields);
        if (!request.field.has_value())
            return result;
        auto query = BuildFilterValues(registry, request, context);
        auto load = [cluster, query = std::move(query)] {
            return cluster->Execute(pg::ClusterHostType::kMaster, query.Statement, query.Parameters)
                .template AsContainer<std::vector<ValueRow>>(pg::kRowTag);
        };
        // Не выводим полноту доступа из наличия организации.
        if constexpr (std::is_same_v<Context, boost::uuids::uuid>) {
            if (reads) {
                FillFilterValues(result,
                    reads->ReadValues(
                        registry, request, context, visibility, std::move(load), [] {}),
                    request.limit);
                return result;
            }
        }
        FillFilterValues(result, load(), request.limit);
        return result;
    } catch (const FilterError& error) {
        throw platform::http::HandlerError<400>{"invalid_filter", error.what()};
    }
}

}  // namespace platform::registry
