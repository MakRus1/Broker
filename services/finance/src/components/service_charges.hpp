#pragma once
#include <components/exchange_rates.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/reporting_charge_row.hpp>
#include <models/service_charge_list_result.hpp>
#include <models/service_charge_registry_result.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace finance::clients::logistics {
class Client;
}  // namespace finance::clients::logistics

namespace finance {

class ServiceChargesComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "finance-service-charges";
    ServiceChargesComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);

    void CheckScope(std::string_view token, const models::ServiceChargeScope& scope) const;
    models::ServiceCharge SaveServiceCharge(const boost::uuids::uuid& organization,
        const platform::auth::Identity& identity, const models::SaveServiceChargeRequest& request,
        const models::ConversionRate& exchange_rate, bool can_write_invoices) const;
    models::ServiceChargeListResult ListServiceCharges(const boost::uuids::uuid& organization,
        const models::ListServiceChargesRequest& request) const;
    models::ServiceCharge FindServiceCharge(const boost::uuids::uuid& organization,
        const models::GetServiceChargeRequest& request) const;
    bool ApplyServiceChargeImport(const platform::auth::Identity& identity,
        const models::ImportServiceChargesRequest& request) const;
    models::ServiceChargeRegistryResult ListServiceChargeRegistry(
        const boost::uuids::uuid& organization,
        const models::ServiceChargeRegistryRequest& request) const;
    models::RegistryFilterValues GetServiceChargeFilterValues(
        const boost::uuids::uuid& organization,
        const models::ServiceChargeFilterValuesRequest& request) const;

  private:
    models::ReportingSummary BuildReporting(const std::string&,
        const std::vector<models::ReportingChargeRow>&, bool transportation_scope) const;

    userver::storages::postgres::ClusterPtr cluster_;
    ExchangeRates& exchange_rates_;
    const clients::logistics::Client& logistics_;
};
}  // namespace finance

template <>
inline constexpr bool userver::components::kHasValidate<finance::ServiceChargesComponent> = true;
