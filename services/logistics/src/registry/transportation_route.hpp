#pragma once
#include <algorithm>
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
            .Column = "(local.document #>> '{rail,origin_station,id}')::UUID",
            .Label = "concat_ws(' · ', local.document #>> '{rail,origin_station,name}', "
                     "local.document #>> '{rail,origin_station,esr_code}')",
            .Lookup = "route_locations",
            .Sortable = false},
        {.Name = "destination_station",
            .Kind = registry::FieldKind::Ref,
            .Column = "(local.document #>> '{rail,destination_station,id}')::UUID",
            .Label = "concat_ws(' · ', local.document #>> '{rail,destination_station,name}', "
                     "local.document #>> '{rail,destination_station,esr_code}')",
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

// Индекс отбирает кандидатов; EXISTS ниже сохраняет условия на один и тот же участок.
template <typename Filters>
void ApplyStationCandidates(registry::QueryBuilder& query, const Filters& filters,
    const std::optional<std::string>& exclude = std::nullopt) {
    for (const auto& filter : filters) {
        if ((filter.field != "origin_station" && filter.field != "destination_station") ||
            (exclude && filter.field == *exclude) || !filter.values || filter.values->empty() ||
            std::any_of(filter.values->begin(), filter.values->end(),
                [](const auto& value) { return value.empty(); }))
            continue;
        const auto expression =
            "public.transportation_route_station_ids(transportations.route_segments, '" +
            filter.field + "')";
        query.WhereValues(registry::Field<boost::uuids::uuid>{filter.field, expression},
            *filter.values, false, true);
    }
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
        ApplyStationCandidates(query, groups.value()[index].filters);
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
