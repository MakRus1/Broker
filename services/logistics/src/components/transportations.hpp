#pragma once
#include <models/shipment_context.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <platform/configs/runtime.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class RoutesComponent;

class TransportationsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportations";
    TransportationsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::Transportation FindTransportation(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const;
    models::TransportationHistoryResult GetTransportationHistory(
        const boost::uuids::uuid& organization, const models::ListHistoryRequest&) const;
    models::Transportation CreateTransportation(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::CreateTransportationRequest&,
        const models::ShipmentContext&, std::string_view access_token) const;
    models::Transportation UpdateTransportation(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, models::UpdateTransportationRequest&,
        const models::ShipmentContext&, std::string_view access_token,
        models::Transportation current) const;
    models::ShipmentRouteProgress GetShipmentRouteProgress(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
    platform::configs::Source configs_;
    RoutesComponent& routes_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::TransportationsComponent> = true;
