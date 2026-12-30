#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/transport_locations/client.hpp>
#include <models/railway_stations.hpp>
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/auth/identity.hpp>
#include <platform/configs/runtime.hpp>
#include <registry/station_reads.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
// Перевозка: карточка, история и данные по участкам маршрута поставки (исполнитель, детали,
// факты). Сценарии маршрута — в transportation_routes.cpp.
class TransportationsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportations";
    TransportationsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);

    models::RegistryFilterValues FilterValues(
        const boost::uuids::uuid& organization, const models::FilterValuesRequest& request);

    models::Transportation FindTransportation(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const;
    models::TransportationHistoryResult GetTransportationHistory(
        const boost::uuids::uuid& organization, const models::ListHistoryRequest&) const;
    models::ShipmentRouteProgress GetShipmentRouteProgress(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;
    models::Transportation CreateTransportation(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::CreateTransportationRequest&) const;
    models::Transportation UpdateTransportation(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::UpdateTransportationRequest&) const;

    // Каждая запись по участку меняет одно исполнение и редакцию перевозки.
    models::Transportation SaveSegment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, std::string_view access_token,
        const models::SaveRouteSegmentRequest&) const;
    models::Transportation RecordActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::RecordActualRequest&) const;
    models::Transportation CorrectActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::CorrectActualRequest&) const;

  private:
    // Перевозка, по которой проверяется запрос до транзакции; редакцию под блокировкой
    // сверяет запрос записи.
    models::Transportation LoadCurrent(const boost::uuids::uuid& organization,
        const boost::uuids::uuid& id, std::int64_t expected_revision) const;
    template <typename Request>
    models::Transportation WriteSegment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, platform::audit::Action<models::Transportation>,
        const Request&, const models::RouteSegment&) const;
    void ValidateCounterparties(std::string_view access_token, const models::RouteSegment& next,
        const models::RouteSegment& previous) const;
    models::RailwayStations FindRailwayStations(
        std::string_view access_token, const std::vector<boost::uuids::uuid>&) const;

    userver::storages::postgres::ClusterPtr cluster_;
    transportation_registry::StationReads station_reads_;
    platform::configs::Source configs_;
    clients::counterparties::Client counterparties_;
    clients::transport_locations::Client transport_locations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::TransportationsComponent> = true;
