#pragma once
#include <algorithm>
#include <logistics/sql_queries.hpp>
#include <openapi/models.hpp>
#include <platform/registry_filters.hpp>
#include <span>
#include <string_view>

namespace logistics::transportation_registry_query::route_registry {
namespace registry = platform::registry;
namespace pg = userver::storages::postgres;

// Список перевозок соединён с поставками: идентификатор строки указывается с таблицей.
inline constexpr registry::Field<boost::uuids::uuid> kIdentity{"id", "transportations.id", true};

constexpr registry::RegistryField ModeField(std::string_view column, std::string_view label) {
    return {.Name = "mode",
        .Kind = registry::FieldKind::Code,
        .Column = column,
        .Label = label,
        .Sortable = false};
}

// Составной FK гарантирует совпадение типа исполнения и участка одной поставки.
inline constexpr auto kModeField = ModeField("shared.type COLLATE \"C\"", "shared.type");
inline constexpr auto kExecutionModeField = ModeField("local.type COLLATE \"C\"", "local.type");

inline constexpr registry::RegistryField kOriginStationField{.Name = "origin_station",
    .Kind = registry::FieldKind::Ref,
    .Column = "(local.data #>> '{rail,origin_station,id}')::UUID",
    .Label = "concat_ws(' · ', local.data #>> '{rail,origin_station,name}', "
             "local.data #>> '{rail,origin_station,esr_code}')",
    .Lookup = "route_locations",
    .Sortable = false};

inline constexpr registry::RegistryField kDestinationStationField{.Name = "destination_station",
    .Kind = registry::FieldKind::Ref,
    .Column = "(local.data #>> '{rail,destination_station,id}')::UUID",
    .Label = "concat_ws(' · ', local.data #>> '{rail,destination_station,name}', "
             "local.data #>> '{rail,destination_station,esr_code}')",
    .Lookup = "route_locations",
    .Sortable = false};

// Фильтры участка используют те же операторы, что поля основного реестра.
inline constexpr std::array<registry::RegistryField, 7> kFields{
    {kModeField, kOriginStationField, kDestinationStationField,
        {.Name = "pol",
            .Kind = registry::FieldKind::Ref,
            .Column = "((shared.sea).pol).id",
            .Label = "concat_ws(' · ', ((shared.sea).pol).name, ((shared.sea).pol).code)",
            .Lookup = "route_locations",
            .Sortable = false},
        {.Name = "pod",
            .Kind = registry::FieldKind::Ref,
            .Column = "((shared.sea).pod).id",
            .Label = "concat_ws(' · ', ((shared.sea).pod).name, ((shared.sea).pod).code)",
            .Lookup = "route_locations",
            .Sortable = false},
        {.Name = "origin_airport",
            .Kind = registry::FieldKind::Ref,
            .Column = "((shared.air).origin_airport).id",
            .Label = "concat_ws(' · ', ((shared.air).origin_airport).name, "
                     "((shared.air).origin_airport).code)",
            .Lookup = "route_locations",
            .Sortable = false},
        {.Name = "destination_airport",
            .Kind = registry::FieldKind::Ref,
            .Column = "((shared.air).destination_airport).id",
            .Label = "concat_ws(' · ', ((shared.air).destination_airport).name, "
                     "((shared.air).destination_airport).code)",
            .Lookup = "route_locations",
            .Sortable = false}}};

// Без конкретной станции может подойти участок без исполнения (в том числе при выборе
// пустого значения). Для порта или аэропорта также нужен общий маршрут поставки.
template <typename Filters> bool RequiresOnlyExecution(const Filters& filters) {
    bool requires_station = false;
    for (const auto& filter : filters) {
        if (filter.field == kModeField.Name)
            continue;
        if (filter.field != kOriginStationField.Name &&
            filter.field != kDestinationStationField.Name)
            return false;
        if (filter.values.has_value()) {
            const auto& values = filter.values.value();
            if (!values.empty() &&
                std::ranges::none_of(values, [](const auto& value) { return value.empty(); }))
                requires_station = true;
        }
    }
    return requires_station;
}

inline constexpr std::array kExecutionFields{
    kExecutionModeField, kOriginStationField, kDestinationStationField};

inline const pg::Query& Relation(bool execution_only) {
    const auto rows = fmt::runtime(sql::kTransportationRegistryRouteRows.GetStatementView());
    static const pg::Query executions{
        fmt::format(rows, fmt::arg("source", "route_segment_executions"),
            fmt::arg("owner", "local"), fmt::arg("id", "transportation_id"),
            fmt::arg("route_join", ""), fmt::arg("where", "{where}"))};
    static const pg::Query route{fmt::format(rows, fmt::arg("source", "transportations"),
        fmt::arg("owner", "route_owner"), fmt::arg("id", "id"),
        fmt::arg("route_join",
            fmt::format(fmt::runtime(sql::kTransportationRegistryRouteJoin.GetStatementView()),
                fmt::arg("owner", "route_owner"))),
        fmt::arg("where", "{where}"))};
    return execution_only ? executions : route;
}

template <typename Groups>
void ApplyGroups(registry::QueryBuilder& query, const Groups& groups,
    const std::optional<int>& skip_group = std::nullopt) {
    using Fields = std::span<const registry::RegistryField>;
    if (!groups.has_value())
        return;
    for (std::size_t index = 0; index < groups.value().size(); ++index) {
        if (skip_group.has_value() && static_cast<int>(index) == skip_group.value())
            continue;
        const auto& filters = groups.value()[index].filters;
        const bool execution_only = RequiresOnlyExecution(filters);
        const auto fields = execution_only ? Fields{kExecutionFields} : Fields{kFields};
        query.WhereExists(Relation(execution_only),
            [&](auto& nested) { registry::ApplyFilters(nested, fields, std::optional{filters}); });
    }
}

template <typename ApplyMain>
inline registry::BuiltQuery BuildValues(const models::ListTransportationsRequest& request,
    const boost::uuids::uuid& organization, const std::string& field, int group,
    const std::optional<std::string>& search, const std::optional<std::string>& after, int limit,
    ApplyMain apply_main) {
    const auto& definition = registry::FindField(kFields, field);
    registry::QueryBuilder query{sql::kListTransportations,
        registry::Order{
            .Expression = "transportations.id", .ById = true, .Type = registry::SqlType::Uuid},
        false, kIdentity};
    query.WhereEqual(
        registry::Field<boost::uuids::uuid>{"organization_id", "transportations.organization_id"},
        organization);
    apply_main(query);
    ApplyGroups(query, request.route_filters, group);
    if (request.route_filters.has_value() &&
        group < static_cast<int>(request.route_filters->size()))
        registry::ApplyFilters(
            query, kFields, std::optional{request.route_filters.value()[group].filters}, field);
    if (definition.Kind == registry::FieldKind::Ref)
        query.WhereEmpty(
            registry::Field<boost::uuids::uuid>{definition.Name, definition.Column}, false);
    const auto join =
        fmt::format(fmt::runtime(sql::kTransportationRegistryRouteJoin.GetStatementView()),
            fmt::arg("owner", "transportations"));
    const pg::Query selection{
        fmt::format(fmt::runtime(sql::kTransportationRegistryFilterValues.GetStatementView()),
            fmt::arg("key", "{key}"), fmt::arg("label", "{label}"), fmt::arg("facet_join", join),
            fmt::arg("where", "{where}"), fmt::arg("limit", "{limit}"))};
    return registry::BuildValues(std::move(query), selection, definition, search, after, limit + 1);
}
}  // namespace logistics::transportation_registry_query::route_registry
