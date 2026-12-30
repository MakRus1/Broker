#pragma once
#include <logistics/sql_queries.hpp>
#include <openapi/models.hpp>
#include <platform/registry_filters.hpp>

namespace logistics::transportation_registry_query::route_registry {
namespace registry = platform::registry;
namespace pg = userver::storages::postgres;

// Список перевозок соединён с поставками: идентификатор строки указывается с таблицей.
inline constexpr registry::Field<boost::uuids::uuid> kIdentity{"id", "transportations.id", true};

// Фильтры участка используют те же операторы, что поля основного реестра.
inline constexpr std::array<registry::RegistryField, 7> kFields{
    {{.Name = "mode",
         .Kind = registry::FieldKind::Code,
         .Column = "shared.type COLLATE \"C\"",
         .Label = "shared.type",
         .Sortable = false},
        {.Name = "origin_station",
            .Kind = registry::FieldKind::Ref,
            .Column = "(local.data #>> '{rail,origin_station,id}')::UUID",
            .Label = "concat_ws(' · ', local.data #>> '{rail,origin_station,name}', "
                     "local.data #>> '{rail,origin_station,esr_code}')",
            .Lookup = "route_locations",
            .Sortable = false},
        {.Name = "destination_station",
            .Kind = registry::FieldKind::Ref,
            .Column = "(local.data #>> '{rail,destination_station,id}')::UUID",
            .Label = "concat_ws(' · ', local.data #>> '{rail,destination_station,name}', "
                     "local.data #>> '{rail,destination_station,esr_code}')",
            .Lookup = "route_locations",
            .Sortable = false},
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

inline const pg::Query& Relation() {
    static const pg::Query relation{
        fmt::format(fmt::runtime(sql::kTransportationRegistryRouteRows.GetStatementView()),
            fmt::arg("route_join",
                fmt::format(fmt::runtime(sql::kTransportationRegistryRouteJoin.GetStatementView()),
                    fmt::arg("owner", "route_owner"))),
            fmt::arg("where", "{where}"))};
    return relation;
}

template <typename Groups>
void ApplyGroups(registry::QueryBuilder& query, const Groups& groups,
    const std::optional<int>& skip_group = std::nullopt) {
    if (!groups.has_value())
        return;
    for (std::size_t index = 0; index < groups.value().size(); ++index) {
        if (skip_group.has_value() && static_cast<int>(index) == skip_group.value())
            continue;
        query.WhereExists(Relation(), [&](auto& nested) {
            registry::ApplyFilters(nested, kFields, std::optional{groups.value()[index].filters});
        });
    }
}

// Составные FK связывают факт с перевозкой и участком одной поставки и организации.
// Без отбора по другим полям непустая станция уже гарантирует существование всех трёх строк.
inline bool OnlyStations(const models::ListTransportationsRequest& request,
    const std::string& field, const std::optional<std::string>& search) {
    return (field == "origin_station" || field == "destination_station") &&
        (!search.has_value() || search.value().empty()) &&
        (!request.filters.has_value() || request.filters.value().empty()) &&
        (!request.route_filters.has_value() || request.route_filters.value().empty());
}

inline pg::Query ValuesQuery(std::string_view source, std::string_view join) {
    return pg::Query{fmt::format(
        fmt::runtime(sql::kTransportationRegistryFilterValues.GetStatementView()),
        fmt::arg("key", "{key}"), fmt::arg("label", "{label}"), fmt::arg("source", source),
        fmt::arg("facet_join", join), fmt::arg("where", "{where}"), fmt::arg("limit", "{limit}"))};
}

inline constexpr std::string_view kTransportations = R"(transportations
JOIN shipments AS shipment
    ON shipment.organization_id = transportations.organization_id
    AND shipment.id = transportations.shipment_id)";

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
    const bool stations = OnlyStations(request, field, search);
    const auto owner = stations ? "local.organization_id" : "transportations.organization_id";
    query.WhereEqual(registry::Field<boost::uuids::uuid>{"organization_id", owner}, organization);
    apply_main(query);
    ApplyGroups(query, request.route_filters, group);
    if (request.route_filters.has_value() &&
        group < static_cast<int>(request.route_filters.value().size()))
        registry::ApplyFilters(
            query, kFields, std::optional{request.route_filters.value()[group].filters}, field);
    if (definition.Kind == registry::FieldKind::Ref)
        query.WhereEmpty(
            registry::Field<boost::uuids::uuid>{definition.Name, definition.Column}, false);
    const auto selection = stations
        ? ValuesQuery("route_segment_executions AS local", "")
        : ValuesQuery(kTransportations,
              fmt::format(fmt::runtime(sql::kTransportationRegistryRouteJoin.GetStatementView()),
                  fmt::arg("owner", "transportations")));
    return registry::BuildValues(std::move(query), selection, definition, search, after, limit + 1);
}
}  // namespace logistics::transportation_registry_query::route_registry
