#include <components/contract_registry.hpp>
#include <converters/contracts.hpp>
#include <models/contract_registry_row.hpp>
#include <platform/registry_read.hpp>
#include <registry/contract_query.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace contracts {

ContractRegistry::ContractRegistry(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-contracts").GetCluster()) {
}

models::ContractListResult ContractRegistry::ListContracts(
    const boost::uuids::uuid& organization, const models::ListContractsRequest& request) const {
    const auto page = platform::registry::ReadPage<models::ContractRegistryRow>(cluster_,
        registry_query::kRegistry, request, organization,
        [](const auto& row) { return row.Contract.Id; });
    std::vector<models::Contract> items;
    items.reserve(page.Rows.size());
    for (const auto& row : page.Rows)
        items.push_back(converters::Convert(row.Contract));
    return models::ContractListResult{.items = std::move(items), .next_cursor = page.NextCursor};
}

models::ContractFilterValuesResult ContractRegistry::GetContractFilterValues(
    const boost::uuids::uuid& organization,
    const models::ContractFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::ContractFilterValuesResult>(
        cluster_, registry_query::kRegistry, request, organization);
}
}  // namespace contracts
