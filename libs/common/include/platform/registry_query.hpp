#pragma once

#include <array>
#include <cstdint>
#include <fmt/format.h>
#include <optional>
#include <platform/registry.hpp>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <userver/storages/postgres/parameter_store.hpp>
#include <userver/storages/postgres/query.hpp>
#include <userver/utils/boost_uuid4.hpp>
#include <userver/utils/datetime/date.hpp>
#include <vector>

namespace platform::registry {
namespace pg = userver::storages::postgres;

// Описание полей и сортировки

enum class CursorKeyType { Text, Date, Int32, Int64 };

template <typename T>
inline constexpr CursorKeyType kCursorKeyType =
    std::is_same_v<T, userver::utils::datetime::Date> ? CursorKeyType::Date
    : std::is_same_v<T, std::int32_t>                 ? CursorKeyType::Int32
    : std::is_same_v<T, std::int64_t>                 ? CursorKeyType::Int64
                                                      : CursorKeyType::Text;

// Тип параметра PostgreSQL. Имя типа попадает в SQL только через SqlName.
enum class SqlType { Text, Uuid, Date, Boolean, BigInt, Integer };

constexpr std::string_view SqlName(SqlType type) {
    switch (type) {
    case SqlType::Uuid:
        return "UUID";
    case SqlType::Date:
        return "DATE";
    case SqlType::Boolean:
        return "BOOLEAN";
    case SqlType::BigInt:
        return "BIGINT";
    case SqlType::Integer:
        return "INTEGER";
    case SqlType::Text:
        break;
    }
    return "TEXT";
}

template <typename T>
inline constexpr SqlType kSqlType = std::is_same_v<T, boost::uuids::uuid> ? SqlType::Uuid
    : std::is_same_v<T, userver::utils::datetime::Date>                   ? SqlType::Date
    : std::is_same_v<T, bool>                                             ? SqlType::Boolean
    : std::is_same_v<T, std::int64_t>                                     ? SqlType::BigInt
    : std::is_same_v<T, std::int32_t>                                     ? SqlType::Integer
                                                                          : SqlType::Text;

// SQL-выражения задаёт разработчик. Значения запроса всегда идут через ParameterStore.
// У каждого члена есть значение по умолчанию: назначенные инициализаторы могут опускать поля.
struct FieldDefinition {
    std::string_view Name{};
    std::string_view Expression{};
    SqlType Type = SqlType::Text;
    bool ById = false;
    std::string_view SortExpression{};
    SqlType SortType = SqlType::Text;
    CursorKeyType CursorType = CursorKeyType::Text;
    CursorKeyType SortCursorType = CursorKeyType::Text;
};

// Тип параметра и курсора следует из C++-типа значения поля.
template <typename T> struct Field : FieldDefinition {
    constexpr Field(std::string_view name, std::string_view expression, bool by_id = false)
        : FieldDefinition{name, expression, kSqlType<T>, by_id, {}, SqlType::Text,
              kCursorKeyType<T>, CursorKeyType::Text} {}

    template <typename SortKey = std::string>
    constexpr Field SortedAs(std::string_view expression) const {
        auto field = *this;
        field.SortExpression = expression;
        field.SortType = kSqlType<SortKey>;
        field.SortCursorType = kCursorKeyType<SortKey>;
        return field;
    }
};

struct Order {
    std::string Expression{};
    bool ById = false;
    SqlType Type = SqlType::Text;
    CursorKeyType CursorType = CursorKeyType::Text;
};

inline Order OrderBy(std::span<const FieldDefinition> fields, std::string_view name) {
    for (const auto& field : fields) {
        if (field.Name == name) {
            const bool sorted = !field.SortExpression.empty();
            return {std::string{sorted ? field.SortExpression : field.Expression}, field.ById,
                sorted ? field.SortType : field.Type,
                sorted ? field.SortCursorType : field.CursorType};
        }
    }
    throw std::logic_error{"Поле не зарегистрировано для сортировки"};
}

// Строки результата и проверка курсора

template <typename Item> struct Row {
    Item Value;
    std::string SortKey;
};

template <typename Item, typename Converter>
auto ConvertItems(const std::vector<Row<Item>>& rows, Converter convert) {
    std::vector<decltype(convert(std::declval<const Item&>()))> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(convert(row.Value));
    return result;
}

template <typename Request>
bool CursorMatches(const Request& request, const std::string& scope, bool identity_order) {
    if (request.after.has_value() &&
        (request.cursor.has_value() || !identity_order || request.descending))
        return false;
    return !request.cursor.has_value() || request.cursor.value().scope == scope;
}

// SQL и связанные параметры передаются вместе.
struct BuiltQuery {
    pg::Query Statement;
    pg::ParameterStore Parameters;
};

// Построитель реестра: SQL-структура и связи задаются разработчиком, значения параметризованы.
class QueryBuilder {
  public:
    QueryBuilder(const pg::Query& selection, Order order, bool descending,
        FieldDefinition identity = Field<boost::uuids::uuid>{"id", "id", true})
        : order_(order), descending_(descending), identity_(identity) {
        statement_ = selection.GetStatementView();
        selection_name_ = selection.GetOptionalNameView().has_value()
            ? std::string{selection.GetOptionalNameView().value()}
            : "registry";
        for (const auto slot : {"{sort_key}", "{where}", "{order_by}", "{limit}"}) {
            const auto position = statement_.find(slot);
            if (position == std::string::npos ||
                statement_.find(slot, position + std::string_view{slot}.size()) !=
                    std::string::npos)
                throw std::logic_error{
                    "Каждое место SQL-шаблона должно встречаться ровно один раз"};
        }
        const auto date_slot = statement_.find("{date_key}");
        if ((order_.CursorType == CursorKeyType::Date && date_slot == std::string::npos) ||
            (date_slot != std::string::npos &&
                statement_.find("{date_key}", date_slot + 10) != std::string::npos))
            throw std::logic_error{"Некорректное место календарного ключа SQL-шаблона"};
    }

    // Условия: значения всегда связываются через ParameterStore.

    template <typename T> void WhereEqual(Field<T> field, const T& value) {
        AddCondition(field.Expression, " = " + Bind(value, field.Type));
    }

    template <typename T> void WhereEqual(Field<T> field, const std::optional<T>& value) {
        if (value.has_value())
            WhereEqual(field, value.value());
    }

    template <typename T>
    void WhereAny(Field<T> field, const std::optional<std::vector<T>>& values) {
        if (values.has_value())
            AddCondition(
                field.Expression, " = ANY(" + Bind(values.value(), field.Type, true) + ")");
    }

    void WhereContains(Field<std::string> field, const std::optional<std::string>& value) {
        const auto pattern = platform::registry::SearchPattern(value);
        if (pattern.has_value())
            AddCondition(field.Expression, " LIKE " + Bind(pattern.value(), SqlType::Text));
    }

    template <typename T> void WhereAtLeast(Field<T> field, const std::optional<T>& value) {
        if (value.has_value())
            AddCondition(field.Expression, " >= " + Bind(value.value(), field.Type));
    }

    template <typename T> void WhereAtMost(Field<T> field, const std::optional<T>& value) {
        if (value.has_value())
            AddCondition(field.Expression, " <= " + Bind(value.value(), field.Type));
    }

    template <typename T> void WhereArrayContains(Field<T> field, const std::optional<T>& value) {
        if (value.has_value())
            AddCondition(
                Bind(value.value(), field.Type), " = ANY(" + std::string{field.Expression} + ")");
    }

    // Сравнение с числом. Оператор выбирает библиотека из фиксированного набора.
    void WhereCompare(FieldDefinition field, std::string_view op, std::int64_t value) {
        AddCondition(field.Expression, " " + std::string{op} + " " + Bind(value, field.Type));
    }

    // Поле и выражение выбираются только из серверного каталога, значения — параметры.
    void WhereValues(FieldDefinition field, const std::vector<std::string>& values,
        bool fold = false, bool array = false) {
        std::vector<std::string> present;
        bool empty = false;
        for (const auto& value : values) {
            if (value.empty())
                empty = true;
            else
                present.push_back(fold ? userver::utils::text::ToLower(value) : value);
        }
        std::string condition;
        if (!present.empty()) {
            std::string parameter;
            if (field.Type == SqlType::Uuid) {
                std::vector<boost::uuids::uuid> ids;
                ids.reserve(present.size());
                for (const auto& value : present)
                    ids.push_back(userver::utils::BoostUuidFromString(value));
                parameter = Bind(ids, SqlType::Uuid, true);
            } else {
                parameter = Bind(present, field.Type, true);
            }
            condition = std::string{field.Expression} + (array ? " && " : " = ANY(") + parameter +
                (array ? "" : ")");
        }
        if (empty) {
            if (!condition.empty())
                condition += " OR ";
            condition += array
                ? "COALESCE(cardinality(" + std::string{field.Expression} + "), 0) = 0"
                : field.Type == SqlType::Text ? std::string{field.Expression} + " = ''"
                                              : std::string{field.Expression} + " IS NULL";
        }
        AddCondition("", condition.empty() ? "FALSE" : "(" + condition + ")");
    }

    void WhereEmpty(FieldDefinition field, bool empty, bool array = false) {
        if (array)
            AddCondition("COALESCE(cardinality(" + std::string{field.Expression} + "), 0)",
                empty ? " = 0" : " <> 0");
        else
            AddCondition(field.Expression,
                field.Type == SqlType::Text ? (empty ? " = ''" : " <> ''")
                                            : (empty ? " IS NULL" : " IS NOT NULL"));
    }

    // Условия связанной коллекции проверяются в одной строке, параметры общие с родителем.
    template <typename Apply> void WhereExists(const pg::Query& relation, Apply apply) {
        auto outer = std::move(conditions_);
        conditions_.clear();
        apply(*this);
        const auto nested = std::move(conditions_);
        conditions_ = std::move(outer);
        std::string statement{relation.GetStatementView()};
        const auto slot = statement.find("{where}");
        if (slot == std::string::npos || statement.find("{where}", slot + 7) != std::string::npos)
            throw std::logic_error{"В запросе связанной коллекции нужен один блок условий"};
        statement.replace(slot, 7, nested.empty() ? "TRUE" : nested);
        AddCondition("", "EXISTS (" + statement + ")");
    }

    // Хотя бы одна из альтернатив: условия каждой собираются отдельно и объединяются через OR.
    template <typename Range, typename Apply> void WhereAnyOf(const Range& items, Apply apply) {
        auto outer = std::move(conditions_);
        std::string alternatives;
        for (const auto& item : items) {
            conditions_.clear();
            apply(*this, item);
            alternatives += (alternatives.empty() ? "(" : " OR (") +
                (conditions_.empty() ? std::string{"TRUE"} : conditions_) + ")";
        }
        conditions_ = std::move(outer);
        AddCondition("", alternatives.empty() ? "FALSE" : "(" + alternatives + ")");
    }

    // Курсорная пагинация

    template <typename Id, typename T> void After(const std::optional<Id>& id, const T& key) {
        if (!id.has_value())
            return;
        const std::string comparison = descending_ ? " < " : " > ";
        if (order_.ById) {
            AddCondition(identity_.Expression, comparison + Bind(id.value(), identity_.Type));
        } else {
            // Параметр наследует COLLATE левого выражения. Принудительный C
            // переопределил бы выбранный полем порядок (например, числовой).
            const auto key_parameter = Bind(key, order_.Type);
            const auto id_parameter = Bind(id.value(), identity_.Type);
            AddCondition("(" + std::string{order_.Expression} + ", " +
                    std::string{identity_.Expression} + ")",
                comparison + "(" + key_parameter + ", " + id_parameter + ")");
        }
    }

    // Сборка SQL для вариантов фильтра и страницы реестра

    BuiltQuery BuildValues(const pg::Query& selection, std::string_view key, std::string_view label,
        std::string_view join, const std::optional<std::string>& after, int limit,
        SqlType key_type = SqlType::Text, std::string_view value_source = {}) && {
        if (after.has_value()) {
            const auto parameter = key_type == SqlType::Uuid
                ? Bind(userver::utils::BoostUuidFromString(after.value()), key_type)
                : Bind(after.value(), key_type);
            AddCondition(key, " > " + parameter);
        }
        const auto limit_parameter = Bind(limit, SqlType::Integer);
        auto statement = fmt::format(fmt::runtime(selection.GetStatementView()),
            fmt::arg("key", key), fmt::arg("label", label), fmt::arg("facet_join", join),
            fmt::arg("value_source", value_source),
            fmt::arg("where", conditions_.empty() ? "TRUE" : conditions_),
            fmt::arg("limit", limit_parameter));
        return {pg::Query{std::move(statement), pg::Query::Name{"registry_filter_values"}},
            std::move(parameters_)};
    }

    BuiltQuery Build(int limit) && {
        const std::string direction = descending_ ? " DESC" : " ASC";
        std::string order;
        if (!order_.ById)
            order = std::string{order_.Expression} + direction + ", ";
        order += std::string{identity_.Expression} + direction;
        const auto limit_parameter = Bind(limit, SqlType::Integer);
        // Ключ курсора всегда читается строкой: числовую сортировку приводим к тексту здесь,
        // чтобы шаблоны запросов не зависели от типа выбранного поля.
        const bool numeric =
            order_.CursorType == CursorKeyType::Int32 || order_.CursorType == CursorKeyType::Int64;
        const std::string sort_key = (order_.ById || order_.CursorType == CursorKeyType::Date)
            ? std::string{"'' COLLATE \"C\""}
            : numeric ? "(" + order_.Expression + ")::TEXT"
                      : order_.Expression;
        auto statement = fmt::format(fmt::runtime(statement_), fmt::arg("sort_key", sort_key),
            fmt::arg("date_key",
                order_.CursorType == CursorKeyType::Date ? order_.Expression : "NULL::DATE"),
            fmt::arg("where", conditions_.empty() ? "TRUE" : conditions_),
            fmt::arg("order_by", order), fmt::arg("limit", limit_parameter));
        return {pg::Query{std::move(statement), pg::Query::Name{std::string{selection_name_}}},
            std::move(parameters_)};
    }

  private:
    // Параметризация и накопление условий

    template <typename T> std::string Bind(const T& value, SqlType type, bool array = false) {
        parameters_.PushBack(value);
        return "$" + std::to_string(parameters_.Size()) + "::" + std::string{SqlName(type)} +
            (array ? "[]" : "");
    }

    void AddCondition(std::string_view expression, const std::string& condition) {
        conditions_ += conditions_.empty() ? "" : "\n  AND ";
        conditions_ += expression;
        conditions_ += condition;
    }

    Order order_;
    bool descending_;
    FieldDefinition identity_;
    std::string statement_;
    std::string selection_name_;
    std::string conditions_;
    pg::ParameterStore parameters_;
};
}  // namespace platform::registry
