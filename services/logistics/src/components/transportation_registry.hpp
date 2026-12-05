#pragma once
#include <openapi/models.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class TransportationRegistry final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportation-registry";
    TransportationRegistry(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::TransportationListResult ListTransportations(
        const boost::uuids::uuid& organization, const models::ListTransportationsRequest&) const;
    models::RegistryFilterValues GetFilterValues(
        const boost::uuids::uuid& organization, const models::FilterValuesRequest&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::TransportationRegistry> = true;
