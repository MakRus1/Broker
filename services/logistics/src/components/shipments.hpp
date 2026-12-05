#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/organizations/client.hpp>
#include <clients/transport_locations/client.hpp>
#include <components/dictionaries_cache.hpp>
#include <components/settings.hpp>
#include <domain/route_plan.hpp>
#include <models/shipment_source.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/formats/json/value.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
// Поставка: карточка, план маршрута, история и создание по команде источника. Проверки во
// внешних сервисах (клиент, логист, контрагенты и локации маршрута) идут до транзакции.
class ShipmentsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "shipments";
    ShipmentsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);

    models::Shipment GetShipment(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const;
    std::vector<models::HistoryEvent> GetHistory(
        const boost::uuids::uuid& organization, const models::ShipmentHistoryRequest&) const;
    // Настройки карточки с логистом клиента по умолчанию.
    models::ShipmentSettings GetSettings(const boost::uuids::uuid& organization,
        std::string_view access_token, const std::optional<boost::uuids::uuid>& customer) const;

    // Ручное создание; повтор с тем же ключом возвращает созданную поставку.
    models::Shipment CreateShipment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, std::string_view access_token,
        models::CreateShipmentRequest) const;
    // Команда доверенного сервиса; повтор того же источника возвращает созданную поставку.
    models::Shipment EnsureCreated(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const ShipmentSource&,
        const models::EnsureShipmentRequest&) const;
    models::Shipment UpdateShipment(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, std::string_view access_token,
        models::UpdateShipmentRequest) const;

  private:
    std::optional<std::string> GetCustomerLogist(
        std::string_view access_token, const boost::uuids::uuid& customer_id) const;
    void ValidateLogist(const boost::uuids::uuid& organization, std::string_view access_token,
        const std::optional<std::string>& subject) const;
    // Дополняет локации плана маршрута и проверяет новых контрагентов участков.
    void ResolveRoute(std::string_view access_token,
        std::vector<models::ShipmentRouteSegment>& segments,
        const std::vector<models::ShipmentRouteSegment>& previous) const;
    domain::route_plan::RouteLocations LoadRouteLocations(
        std::string_view access_token, const std::vector<models::ShipmentRouteSegment>&) const;
    void ValidateRouteCounterparties(std::string_view access_token,
        const std::vector<models::ShipmentRouteSegment>&,
        const std::vector<models::ShipmentRouteSegment>&) const;
    std::optional<models::Shipment> FindCreatedShipment(const boost::uuids::uuid&,
        const ShipmentSource&, const userver::formats::json::Value&) const;
    models::Shipment CreateShipmentFromSource(const boost::uuids::uuid&,
        const platform::auth::Identity&, const models::CreateShipmentRequest&,
        const ShipmentSource&, const userver::formats::json::Value&) const;

    userver::storages::postgres::ClusterPtr cluster_;
    SettingsComponent& settings_;
    DictionariesCache& dictionaries_;
    clients::counterparties::Client counterparties_;
    clients::organizations::Client organizations_;
    clients::transport_locations::Client transport_locations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::ShipmentsComponent> = true;
