#include <components/sales_registry.hpp>
#include <models/registry_row.hpp>
#include <platform/registry_read.hpp>
#include <registry/fields.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

template <typename Item>
models::RegistryPage<Item> ReadPage(const pg::ClusterPtr& cluster,
    const registry::Definition<models::ListSalesRequest, boost::uuids::uuid>& definition,
    const boost::uuids::uuid& organization, const models::ListSalesRequest& request) {
    const auto page = registry::ReadPage<models::RegistryRow>(
        cluster, definition, request, organization, [](const auto& row) { return row.Id; });
    models::RegistryPage<Item> response{.items = {}, .next_cursor = page.NextCursor};
    response.items.reserve(page.Rows.size());
    for (const auto& row : page.Rows)
        response.items.push_back(models::ParseModelJson(row.Document, std::type_identity<Item>{}));
    return response;
}
}  // namespace

namespace sales {
namespace pg = userver::storages::postgres;

SalesRegistry::SalesRegistry(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

models::RegistryPage<models::SalesCard> SalesRegistry::ListCards(
    const boost::uuids::uuid& organization, const models::ListSalesRequest& request) const {
    return ReadPage<models::SalesCard>(
        cluster_, registry_query::kCardsRegistry, organization, request);
}

models::RegistryFilterValues SalesRegistry::GetCardsFilterValues(
    const boost::uuids::uuid& organization, const models::SalesFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::RegistryFilterValues>(
        cluster_, registry_query::kCardsRegistry, request, organization);
}

models::RegistryPage<models::Inquiry> SalesRegistry::ListInquiries(
    const boost::uuids::uuid& organization, const models::ListSalesRequest& request) const {
    return ReadPage<models::Inquiry>(
        cluster_, registry_query::kInquiriesRegistry, organization, request);
}

models::RegistryFilterValues SalesRegistry::GetInquiriesFilterValues(
    const boost::uuids::uuid& organization, const models::SalesFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::RegistryFilterValues>(
        cluster_, registry_query::kInquiriesRegistry, request, organization);
}

}  // namespace sales
