#pragma once
#include <clients/counterparties/client.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <vector>

namespace contracts {
class ContractsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "contracts-contracts";
    ContractsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);

    void ValidateContractParties(
        std::string_view access_token, const models::SaveContractRequest&) const;
    models::Contract SaveContract(const boost::uuids::uuid& organization,
        const platform::auth::Identity& identity, const models::SaveContractRequest& request) const;
    models::Contract FindContract(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const;
    std::vector<models::ContractEvent> GetHistory(
        const boost::uuids::uuid& organization, const models::ContractHistoryRequest&) const;

  private:
    clients::counterparties::Client counterparties_;
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace contracts

template <>
inline constexpr bool userver::components::kHasValidate<contracts::ContractsComponent> = true;
