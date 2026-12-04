#pragma once
#include <models/shipment_context.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class RouteIntegrations;

class RoutesComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportation-routes";
    RoutesComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::Transportation SaveRoute(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, std::string_view access_token, models::SetRouteRequest&,
        const models::ShipmentContext&, models::Transportation current) const;
    // Проверяет маршрут и переносит его в перевозку. true — перевозка пишет свои данные
    // по участкам поставки, и запись должна убедиться, что маршрут поставки не изменился.
    bool PrepareRouteWrite(std::string_view access_token, models::SetRouteRequest&,
        const models::ShipmentContext&, models::Transportation&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
    RouteIntegrations& integrations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::RoutesComponent> = true;
