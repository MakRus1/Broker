#pragma once
#include <logistics/sql_queries.hpp>
#include <openapi/models.hpp>
#include <platform/registry_filters.hpp>

namespace logistics::shipment_registry_query::route_registry {
namespace registry = platform::registry;
namespace pg = userver::storages::postgres;

// Фильтры участка используют те же операторы, что поля основного реестра.
inline constexpr std::array<registry::RegistryField, 7> kFields{{{.Name = "mode",
                                                                     .Kind =
                                                                         registry::FieldKind::Text,
                                                                     .Column =
                                                                         "COALESCE(leg.type, '')",
                                                                     .Label = "leg.type",
                                                                     .Sortable = false},
    {.Name = "origin_name",
        .Kind = registry::FieldKind::Text,
        .Column = "COALESCE((leg.plan).origin_name, '')",
        .Label = "(leg.plan).origin_name",
        .Sortable = false},
    {.Name = "destination_name",
        .Kind = registry::FieldKind::Text,
        .Column = "COALESCE((leg.plan).destination_name, '')",
        .Label = "(leg.plan).destination_name",
        .Sortable = false},
    {.Name = "pol",
        .Kind = registry::FieldKind::Ref,
        .Column = "((leg.sea).pol).id",
        .Label = "concat_ws(' · ', ((leg.sea).pol).name, ((leg.sea).pol).code)",
        .Lookup = "route_locations",
        .Sortable = false},
    {.Name = "pod",
        .Kind = registry::FieldKind::Ref,
        .Column = "((leg.sea).pod).id",
        .Label = "concat_ws(' · ', ((leg.sea).pod).name, ((leg.sea).pod).code)",
        .Lookup = "route_locations",
        .Sortable = false},
    {.Name = "origin_airport",
        .Kind = registry::FieldKind::Ref,
        .Column = "((leg.air).origin_airport).id",
        .Label =
            "concat_ws(' · ', ((leg.air).origin_airport).name, ((leg.air).origin_airport).code)",
        .Lookup = "route_locations",
        .Sortable = false},
    {.Name = "destination_airport",
        .Kind = registry::FieldKind::Ref,
        .Column = "((leg.air).destination_airport).id",
        .Label = "concat_ws(' · ', ((leg.air).destination_airport).name, "
                 "((leg.air).destination_airport).code)",
        .Lookup = "route_locations",
        .Sortable = false}}};

template <typename Groups>
void ApplyGroups(registry::QueryBuilder& query, const Groups& groups,
    const std::optional<int>& skip_group = std::nullopt) {
    if (!groups.has_value())
        return;
    for (std::size_t index = 0; index < groups.value().size(); ++index) {
        if (skip_group.has_value() && static_cast<int>(index) == skip_group.value())
            continue;
        query.WhereExists(sql::kShipmentRegistryRouteRows, [&](auto& nested) {
            registry::ApplyFilters(nested, kFields, std::optional{groups.value()[index].filters});
        });
    }
}

template <typename ApplyMain>
inline registry::BuiltQuery BuildValues(const models::ListShipmentsRequest& request,
    const boost::uuids::uuid& organization, const std::string& field, int group,
    const std::optional<std::string>& search, const std::optional<std::string>& after, int limit,
    ApplyMain apply_main) {
    const auto& definition = registry::FindField(kFields, field);
    registry::QueryBuilder query{sql::kListShipments,
        registry::Order{.Expression = "id", .ById = true, .Type = registry::SqlType::Uuid}, false};
    query.WhereEqual(
        registry::Field<boost::uuids::uuid>{"organization_id", "candidate.organization_id"},
        organization);
    const auto key = definition.MatchSql();
    const pg::Query match{
        fmt::format(fmt::runtime(sql::kShipmentRegistryRouteCandidateMatch.GetStatementView()),
            fmt::arg("key", key), fmt::arg("where", "{where}"))};
    query.WhereExists(match, [&](auto& nested) {
        apply_main(nested);
        ApplyGroups(nested, request.route_filters, group);
        if (request.route_filters.has_value() &&
            group < static_cast<int>(request.route_filters.value().size()))
            registry::ApplyFilters(nested, kFields,
                std::optional{request.route_filters.value()[group].filters}, field);
    });
    // Кандидат уже несёт ключ в нужном виде: сравнивается как есть, без повторного lower().
    const registry::RegistryField candidate{.Name = definition.Name,
        .Kind = definition.Kind == registry::FieldKind::Ref ? registry::FieldKind::Ref
                                                            : registry::FieldKind::Code,
        .Column = "candidate.value",
        .Label = "candidate.label",
        .Sortable = false};
    if (candidate.Kind == registry::FieldKind::Ref)
        query.WhereEmpty(
            registry::Field<boost::uuids::uuid>{candidate.Name, candidate.Column}, false);
    const auto source =
        fmt::format(fmt::runtime(sql::kShipmentRegistryRouteCandidates.GetStatementView()),
            fmt::arg("key", key), fmt::arg("label", definition.LabelSql()));
    return registry::BuildValues(std::move(query), sql::kShipmentRegistryRouteFilterValues,
        candidate, search, after, limit + 1, source);
}
}  // namespace logistics::shipment_registry_query::route_registry
