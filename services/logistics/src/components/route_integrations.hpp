#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/transport_locations/client.hpp>
#include <models/railway_stations.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>

namespace logistics {
// Проверки маршрута перевозки во внешних справочниках: контрагенты и ЖД-станции.
class RouteIntegrations final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportation-route-integrations";
    RouteIntegrations(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    // Проверяет связанные данные и заменяет станции в запросе каноническими значениями.
    void PrepareRoute(std::string_view access_token, models::SetRouteRequest&,
        const models::Transportation& previous) const;

  private:
    void ValidateRouteCounterparties(std::string_view access_token,
        const std::vector<models::SetRouteSegmentsItem>&,
        const std::vector<models::RouteSegment>&) const;
    models::RailwayStations FindRailwayStations(
        std::string_view access_token, const std::vector<boost::uuids::uuid>&) const;

    clients::counterparties::Client counterparties_;
    clients::transport_locations::Client transport_locations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::RouteIntegrations> = true;
