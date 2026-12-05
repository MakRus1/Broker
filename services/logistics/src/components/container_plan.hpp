#pragma once
#include <components/settings.hpp>
#include <models/container_plan.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class ContainerPlanComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "shipment-container-plan";
    ContainerPlanComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::ShipmentItem AddPlannedContainer(
        const models::AddItemRequest&, const platform::auth::Identity&) const;
    models::ContainerPlanListResult ListPlan(
        const boost::uuids::uuid& organization, const models::ListItemsRequest&) const;
    models::ShipmentItem UpdatePlannedContainer(
        const models::UpdateItemRequest&, const platform::auth::Identity&) const;
    // Создаёт перевозки по позиции в одной транзакции с новой редакцией позиции.
    models::ContainerPlanCreateTransportationsResult CreateTransportations(
        const models::CreateTransportationsRequest&, const platform::auth::Identity&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
    SettingsComponent& settings_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::ContainerPlanComponent> = true;
