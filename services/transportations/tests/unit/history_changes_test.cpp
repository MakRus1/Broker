#include <array>
#include <openapi/models.hpp>
#include <platform/audit/changes.hpp>
#include <userver/formats/json/serialize.hpp>
#include <userver/utest/utest.hpp>

namespace transportations {
namespace {
namespace audit = platform::audit;
using userver::formats::json::FromString;

constexpr std::array<std::string_view, 2> kParts{"name", "email"};
constexpr std::array<audit::HistoryField, 6> kFields{{
    {.Name = "name"},
    {.Name = "roles", .Kind = audit::ValueKind::Set},
    {.Name = "contacts", .Kind = audit::ValueKind::List, .Parts = kParts},
    {.Name = "archived", .Kind = audit::ValueKind::Flag},
    {.Name = "amount_minor", .Kind = audit::ValueKind::Number, .Scale = 2},
    {.Name = "logist", .Kind = audit::ValueKind::Code, .Lookup = "employees"},
}};

UTEST(HistoryChanges, ComparesOnlyDescribedFieldsAndIgnoresSetOrder) {
    const auto before = FromString(
        R"({"revision":1,"name":"A","roles":["b","a"],"contacts":[],"archived":false,
            "amount_minor":100,"note":"x"})");
    const auto after = FromString(
        R"({"revision":2,"name":"A","roles":["a","b"],"contacts":[{"id":"1","name":"Анна",
            "email":null}],"archived":true,"amount_minor":250,"note":"y","logist":"s"})");
    const auto changes = audit::Diff(kFields, before, after);
    ASSERT_EQ(changes.size(), 4);
    EXPECT_EQ(changes[0].Field->Name, "contacts");
    EXPECT_EQ(changes[0].Before, std::vector<std::string>{});
    EXPECT_EQ(changes[0].After, std::vector<std::string>{"Анна"});
    EXPECT_EQ(changes[1].Field->Name, "archived");
    EXPECT_EQ(changes[1].After, std::vector<std::string>{"true"});
    EXPECT_EQ(changes[2].After, std::vector<std::string>{"250"});
    EXPECT_EQ(changes[3].Field->Name, "logist");
}

constexpr std::array<audit::HistoryField, 2> kMoneyFields{{
    {.Name = "rate.value", .Kind = audit::ValueKind::Number, .Scale = 6},
    {.Name = "total_minor", .Kind = audit::ValueKind::Money, .Scale = 2, .Currency = "currency"},
}};

UTEST(HistoryChanges, MoneyKeepsCurrencyAndNestedFieldsAreRead) {
    const auto before =
        FromString(R"({"rate":{"value":1000000},"total_minor":100,"currency":"RUB"})");
    const auto after = FromString(R"({"rate":{},"total_minor":100,"currency":"USD"})");
    const auto changes =
        audit::Diff(kMoneyFields, before, after, audit::Subject{.Entity = "line", .Id = "1"});
    ASSERT_EQ(changes.size(), 2);
    EXPECT_EQ(changes[0].Field->Name, "rate.value");
    EXPECT_EQ(changes[0].Before, std::vector<std::string>{"1000000"});
    EXPECT_EQ(changes[0].After, std::vector<std::string>{});
    // Та же сумма в другой валюте — изменение.
    EXPECT_EQ(changes[1].Before, std::vector<std::string>{"100 RUB"});
    EXPECT_EQ(changes[1].After, std::vector<std::string>{"100 USD"});
    ASSERT_TRUE(changes[1].On.has_value());
    EXPECT_EQ(changes[1].On->Entity, "line");
}

constexpr std::array<audit::HistoryField, 1> kItemFields{{{.Name = "name"}}};
constexpr audit::HistoryItems kOrdered{
    .Path = "items", .Entity = "item", .Fields = kItemFields, .Ordered = true};
constexpr audit::HistoryItems kUnordered{
    .Path = "items", .Entity = "item", .Fields = kItemFields, .Contents = false};

UTEST(HistoryChanges, ItemsAreMatchedByKey) {
    const auto before = FromString(R"({"items":[{"id":"a","name":"A"},{"id":"b","name":"B"}]})");
    const auto after = FromString(R"({"items":[{"id":"b","name":"B"},{"id":"a","name":"A2"},
        {"id":"c","name":"C"}]})");
    const auto changes = audit::ItemChanges(kOrdered, before, after);
    std::vector<std::string> keys;
    for (const auto& change : changes)
        keys.push_back(change.On->Id + "." + std::string{change.Field->Name});
    // Перестановка меняет только номер; новый элемент — included, номер и заполненные поля.
    EXPECT_EQ(keys,
        (std::vector<std::string>{
            "b.position", "a.position", "a.name", "c.included", "c.position", "c.name"}));
    EXPECT_EQ(changes[0].Before, std::vector<std::string>{"2"});
    EXPECT_EQ(changes[0].After, std::vector<std::string>{"1"});
    EXPECT_EQ(changes[3].Before, std::vector<std::string>{"false"});
    EXPECT_EQ(changes[5].Before, std::vector<std::string>{});

    // Исчезновение без полей элемента; порядок не учитывается.
    const auto removed = audit::ItemChanges(kUnordered, after, before);
    ASSERT_EQ(removed.size(), 2);
    EXPECT_EQ(removed[0].Field->Name, "name");
    EXPECT_EQ(removed[1].On->Id, "c");
    EXPECT_EQ(removed[1].Field->Name, "included");
    EXPECT_EQ(removed[1].After, std::vector<std::string>{"false"});

    // Без снимка «до» состояние «до» не известно.
    const auto created = audit::ItemChanges(kUnordered, std::nullopt, before);
    ASSERT_EQ(created.size(), 2);
    EXPECT_FALSE(created[0].Before.has_value());
}

UTEST(HistoryChanges, CreationShowsOnlyFilledFields) {
    const auto after = FromString(R"({"name":"A","roles":[],"archived":false,"logist":null})");
    const auto changes = audit::Diff(kFields, std::nullopt, after);
    ASSERT_EQ(changes.size(), 1);
    EXPECT_EQ(changes[0].Field->Name, "name");
    EXPECT_FALSE(changes[0].Before.has_value());
}

UTEST(HistoryChanges, BeforeIsTrustedOnlyForAdjacentRevision) {
    audit::Entry entry;
    entry.After = FromString(R"({"revision":3,"name":"C"})");
    entry.Before = FromString(R"({"revision":2,"name":"B"})");
    EXPECT_TRUE(audit::ReliableBefore(entry).has_value());
    entry.Before = FromString(R"({"revision":1,"name":"A"})");
    EXPECT_FALSE(audit::ReliableBefore(entry).has_value());
    entry.Before = FromString(R"({"name":"A"})");
    EXPECT_FALSE(audit::ReliableBefore(entry).has_value());
    entry.After = FromString(R"({"name":"C"})");
    EXPECT_TRUE(audit::ReliableBefore(entry).has_value());
}

UTEST(HistoryChanges, ConvertsToApiModel) {
    const auto changes = audit::Diff(kFields, FromString(R"({"amount_minor":1})"),
        FromString(R"({"amount_minor":2,"logist":"s"})"));
    const auto models = audit::ConvertChanges<models::HistoryChange>(changes);
    ASSERT_EQ(models.size(), 2);
    EXPECT_EQ(models[0].field, "amount_minor");
    EXPECT_EQ(models[0].kind, models::HistoryValueKind::Number);
    EXPECT_EQ(models[0].scale, 2);
    EXPECT_EQ(models[1].lookup, "employees");
    EXPECT_EQ(models[1].before, std::vector<std::string>{});
}
}  // namespace
}  // namespace transportations
