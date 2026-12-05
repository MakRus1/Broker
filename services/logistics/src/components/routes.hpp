#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/transport_locations/client.hpp>
#include <models/railway_stations.hpp>
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
// Данные перевозки по участкам маршрута поставки: исполнитель, детали и факты.
// Каждая запись меняет один участок и редакцию перевозки.
class RoutesComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportation-routes";
    RoutesComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);

    models::Transportation SaveSegment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, std::string_view access_token,
        const models::SaveRouteSegmentRequest&, const models::Transportation& current) const;
    models::Transportation RecordActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::RecordActualRequest&,
        const models::Transportation& current) const;
    models::Transportation CorrectActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::CorrectActualRequest&,
        const models::Transportation& current) const;

  private:
    template <typename Request>
    models::Transportation Write(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, platform::audit::Action<models::Transportation>,
        const Request&, const models::RouteSegment&) const;
    void ValidateCounterparties(std::string_view access_token, const models::RouteSegment& next,
        const models::RouteSegment& previous) const;
    models::RailwayStations FindRailwayStations(
        std::string_view access_token, const std::vector<boost::uuids::uuid>&) const;

    userver::storages::postgres::ClusterPtr cluster_;
    clients::counterparties::Client counterparties_;
    clients::transport_locations::Client transport_locations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::RoutesComponent> = true;
