#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/organizations/client.hpp>
#include <components/dictionaries_cache.hpp>
#include <components/settings.hpp>
#include <models/shipment_context.hpp>
#include <models/shipment_route_snapshot.hpp>
#include <models/shipment_source.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class ShipmentsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "shipments";
    ShipmentsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    std::optional<std::string> GetCustomerLogist(
        std::string_view access_token, const boost::uuids::uuid& customer_id) const;
    void ValidateLogist(const boost::uuids::uuid& organization, std::string_view access_token,
        const std::optional<std::string>& subject) const;

    models::Shipment GetShipment(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;
    std::vector<models::HistoryEvent> GetHistory(
        const boost::uuids::uuid& organization, const models::ShipmentHistoryRequest&) const;
    // Маршрут и условия поставок, которые наследуют их перевозки.
    std::vector<models::ShipmentContext> FindShipmentContexts(
        const boost::uuids::uuid& organization,
        const std::vector<boost::uuids::uuid>& shipment_ids) const;
    models::ShipmentContext GetShipmentContext(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;
    models::Shipment UpdateShipment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::UpdateShipmentRequest&) const;
    models::ShipmentRouteSnapshot GetShipmentRouteSnapshot(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;
    std::optional<models::Shipment> FindManualShipmentReplay(const boost::uuids::uuid& organization,
        const models::CreateShipmentRequest&, const ShipmentSource&,
        const userver::formats::json::Value&) const;
    std::optional<models::Shipment> FindCreatedShipment(const boost::uuids::uuid&,
        const ShipmentSource&, const userver::formats::json::Value&) const;
    models::Shipment CreateShipmentFromSource(const boost::uuids::uuid&,
        const platform::auth::Identity&, const models::CreateShipmentRequest&,
        const ShipmentSource&, const userver::formats::json::Value&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
    SettingsComponent& settings_;
    DictionariesCache& dictionaries_;
    clients::counterparties::Client counterparties_;
    clients::organizations::Client organizations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::ShipmentsComponent> = true;
