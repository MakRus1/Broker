#pragma once
#include <charconv>
#include <concepts>
#include <limits>
#include <platform/handler_error.hpp>
#include <platform/registry_filters.hpp>

namespace platform::registry {
// Сортировка приходит строкой или перечислением OpenAPI.
template <typename Sort> std::string SortName(const Sort& sort) {
    if constexpr (std::is_convertible_v<const Sort&, std::string_view>)
        return std::string{sort};
    else
        return std::string{EnumValue(sort)};
}

// Числа передаются в JSON-курсоре строкой, но проверяются по C++-типу ключа.
inline void ValidateCursorKey(CursorKeyType type, std::string_view value) {
    if (type != CursorKeyType::Int32 && type != CursorKeyType::Int64)
        return;
    std::int64_t number{};
    const auto [end, error] = std::from_chars(value.data(), value.data() + value.size(), number);
    if (error != std::errc{} || end != value.data() + value.size() ||
        (type == CursorKeyType::Int32 &&
            (number < std::numeric_limits<std::int32_t>::min() ||
                number > std::numeric_limits<std::int32_t>::max())))
        throw platform::http::HandlerError<400>{
            "invalid_cursor", "Некорректное числовое значение курсора"};
}

template <typename Cursor>
void ValidateListCursor(
    const std::optional<Cursor>& cursor, const std::string& scope, bool date_sort = false) {
    if (!cursor)
        return;
    bool has_date = false;
    if constexpr (requires { cursor->date_value; })
        has_date = cursor->date_value.has_value();
    const bool valid = cursor->scope == scope && date_sort == has_date &&
        date_sort != cursor->text_value.has_value();
    if (!valid)
        throw platform::http::HandlerError<400>{
            "invalid_cursor", "Курсор не соответствует фильтрам или сортировке"};
}

template <typename Cursor, typename Id, typename Row>
Cursor MakeListCursor(
    const Id& id, const Row& row, const std::string& scope, bool date_sort = false) {
    if constexpr (requires {
                      row.DateKey;
                      row.TextKey;
                  })
        return {.date_value = date_sort ? row.DateKey : std::nullopt,
            .id = id,
            .scope = scope,
            .text_value = date_sort ? std::nullopt : std::optional{row.TextKey}};
    else
        // Ключ сортировки строки — текст, даже при сортировке по дате.
        return {.id = id, .scope = scope, .text_value = row.SortKey};
}

// Запрос читает на одну строку больше. Курсор указывает на последнюю возвращаемую строку.
template <typename Cursor, typename Row, typename GetId>
std::optional<Cursor> FinishListPage(std::vector<Row>& rows, std::size_t limit,
    const std::string& scope, GetId get_id, bool date_sort = false) {
    if (rows.size() <= limit || limit == 0)
        return std::nullopt;
    rows.resize(limit);
    const auto& last = rows.back();
    return MakeListCursor<Cursor>(get_id(last), last, scope, date_sort);
}

// Каталог и ограничения области остаются в сервисе. Курсор и границы страницы — общие.
template <typename Request>
BuiltQuery BuildPage(
    QueryBuilder builder, std::span<const RegistryField> fields, const Request& request) {
    using Cursor = typename std::remove_cvref_t<decltype(request.cursor)>::value_type;
    std::optional<decltype(Cursor::id)> after;
    if (request.cursor.has_value())
        after = request.cursor.value().id;
    else if constexpr (requires { request.after; })
        after = request.after;
    const auto& cursor = request.cursor;
    // Ключ даты есть у курсора, только если строки реестра отдают DateKey.
    if constexpr (requires(const Cursor& value) { value.date_value; })
        if (after.has_value() && cursor.has_value() && cursor->date_value.has_value()) {
            builder.After(after, cursor->date_value.value());
            return std::move(builder).Build(request.limit + 1);
        }
    const auto key = cursor.has_value() ? cursor->text_value.value_or("") : "";
    if (after.has_value())
        ValidateCursorKey(RegistryOrderBy(fields, SortName(request.sort)).CursorType, key);
    builder.After(after, key);
    return std::move(builder).Build(request.limit + 1);
}

inline BuiltQuery BuildFilterValues(QueryBuilder builder, std::span<const RegistryField> fields,
    const pg::Query& selection, const std::string& field, const std::optional<std::string>& search,
    const std::optional<std::string>& after, int limit,
    const std::optional<std::vector<std::string>>& candidates = std::nullopt) {
    const auto& definition = FindField(fields, field);
    ApplyCandidates(builder, definition, candidates);
    return BuildValues(std::move(builder), selection, definition, search, after, limit + 1);
}

// Описание реестра связывает каталог и SQL с ограничениями конкретного сервиса.
template <typename Request, typename Context> struct Definition {
    std::span<const RegistryField> Fields;
    const pg::Query& Values;
    QueryBuilder (*Filters)(const Request&, const Context&, const std::optional<std::string>&);
};

// Реестр без значений фильтра: только каталог и ограничения области.
template <typename Request, typename Context> struct PageDefinition {
    std::span<const RegistryField> Fields;
    QueryBuilder (*Filters)(const Request&, const Context&, const std::optional<std::string>&);
};

template <typename Registry, typename Request, typename Context>
concept PageRegistry =
    requires(const Registry& registry, const Request& request, const Context& context) {
        { registry.Fields } -> std::convertible_to<std::span<const RegistryField>>;
        {
            registry.Filters(request, context, std::optional<std::string>{})
        } -> std::same_as<QueryBuilder>;
    };

template <typename Registry, typename Request, typename Context>
    requires PageRegistry<Registry, Request, Context>
BuiltQuery BuildPage(const Registry& definition, const Request& request, const Context& context) {
    return BuildPage(
        definition.Filters(request, context, std::nullopt), definition.Fields, request);
}

template <typename Request, typename Context>
BuiltQuery BuildFilterValues(const Definition<Request, Context>& definition, const Request& request,
    const Context& context, const std::string& field, const std::optional<std::string>& search,
    const std::optional<std::string>& after, int limit,
    const std::optional<std::vector<std::string>>& candidates = std::nullopt) {
    return BuildFilterValues(definition.Filters(request, context, field), definition.Fields,
        definition.Values, field, search, after, limit, candidates);
}

template <typename Request, typename Context, typename ValuesRequest>
BuiltQuery BuildFilterValues(const Definition<Request, Context>& definition,
    const ValuesRequest& request, const Context& context) {
    return BuildFilterValues(definition, request.registry, context, request.field.value(),
        request.query, request.after, request.limit, request.candidates);
}
}  // namespace platform::registry
