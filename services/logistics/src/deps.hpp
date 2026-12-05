#pragma once
#include <components/actuals.hpp>
#include <components/cargo_suggestions.hpp>
#include <components/container_plan.hpp>
#include <components/routes.hpp>
#include <components/settings.hpp>
#include <components/shipment_registry.hpp>
#include <components/shipment_routes.hpp>
#include <components/shipments.hpp>
#include <components/transportation_registry.hpp>
#include <components/transportations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace logistics {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    ShipmentsComponent* shipments;
    ShipmentRegistryComponent* shipment_registry;
    SettingsComponent* settings;
    ShipmentRoutes* shipment_routes;
    ContainerPlanComponent* container_plan;
    CargoSuggestionsComponent* cargo_suggestions;
    TransportationsComponent* transportations;
    TransportationRegistry* transportation_registry;
    RoutesComponent* routes;
    ActualsComponent* actuals;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .shipments = &component_context.FindComponent<ShipmentsComponent>(),
            .shipment_registry = &component_context.FindComponent<ShipmentRegistryComponent>(),
            .settings = &component_context.FindComponent<SettingsComponent>(),
            .shipment_routes = &component_context.FindComponent<ShipmentRoutes>(),
            .container_plan = &component_context.FindComponent<ContainerPlanComponent>(),
            .cargo_suggestions = &component_context.FindComponent<CargoSuggestionsComponent>(),
            .transportations = &component_context.FindComponent<TransportationsComponent>(),
            .transportation_registry = &component_context.FindComponent<TransportationRegistry>(),
            .routes = &component_context.FindComponent<RoutesComponent>(),
            .actuals = &component_context.FindComponent<ActualsComponent>(),
        });
}

}  // namespace logistics
