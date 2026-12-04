#pragma once
#include <models/contract_list_result.hpp>
#include <openapi/models.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace contracts {
class ContractRegistry final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "contracts-registry";
    ContractRegistry(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::ContractListResult ListContracts(
        const boost::uuids::uuid& organization, const models::ListContractsRequest&) const;
    models::RegistryFilterValues GetContractFilterValues(
        const boost::uuids::uuid& organization, const models::ContractFilterValuesRequest&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace contracts

template <>
inline constexpr bool userver::components::kHasValidate<contracts::ContractRegistry> = true;
