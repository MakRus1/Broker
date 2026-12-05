#include <components/shipment_registry.hpp>
#include <converters/shipment_registry.hpp>
#include <logistics/sql_queries.hpp>
#include <models/shipment_registry_row.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry_read.hpp>
#include <registry/shipment_query.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

ShipmentRegistryComponent::ShipmentRegistryComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()) {
}

models::RegistryFilterValues ShipmentRegistryComponent::GetShipmentFilterValues(
    const models::ShipmentsFilterValuesRequest& request,
    const boost::uuids::uuid& organization) const {
    try {
        models::RegistryFilterValues result;
        const bool route = request.scope == models::FilterValuesScope::Route;
        result.fields = registry::DescribeFields<models::RegistryField>(route
                ? std::span<const registry::RegistryField>{shipment_registry_query::route_registry::
                          kFields}
                : std::span<const registry::RegistryField>{
                      shipment_registry_query::registry_fields::kFields});
        if (!request.field.has_value())
            return result;
        if (route && request.candidates.has_value())
            throw registry::FilterError{"Для участка используйте поиск значений, а не candidates"};
        if (route &&
            request.group > static_cast<int>(request.registry.route_filters.has_value()
                                    ? request.registry.route_filters.value().size()
                                    : 0))
            throw registry::FilterError{"Некорректный номер группы участка"};
        if (!route && request.group != 0)
            throw registry::FilterError{"Номер группы допустим только для участка"};
        const auto query = route
            ? shipment_registry_query::route_registry::BuildValues(request.registry, organization,
                  request.field.value(), request.group, request.query, request.after, request.limit,
                  [&](auto& builder) {
                      registry::ApplyFilters(builder,
                          shipment_registry_query::registry_fields::kFields,
                          request.registry.filters);
                  })
            : platform::registry::BuildFilterValues(
                  shipment_registry_query::kRegistry, request, organization);
        const auto rows =
            cluster_->Execute(pg::ClusterHostType::kMaster, query.Statement, query.Parameters)
                .AsContainer<std::vector<registry::ValueRow>>(pg::kRowTag);
        platform::registry::FillFilterValues(result, rows, request.limit);
        return result;
    } catch (const registry::FilterError& error) {
        throw platform::ApiError<400>{"invalid_filter", error.what()};
    }
}

models::ShipmentsListResult ShipmentRegistryComponent::FindShipments(
    const models::ListShipmentsRequest& request, const boost::uuids::uuid& organization) const {
    const auto page = platform::registry::ReadPage<models::ShipmentRegistryRow>(cluster_,
        shipment_registry_query::kRegistry, request, organization,
        [](const auto& row) { return row.Shipment.Id; });
    return models::ShipmentsListResult{
        .items = converters::Convert(page.Rows), .next_cursor = page.NextCursor};
}

}  // namespace logistics
