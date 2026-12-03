#pragma once
#include <components/cargo_suggestions.hpp>
#include <components/container_plan.hpp>
#include <components/settings.hpp>
#include <components/shipment_registry.hpp>
#include <components/shipment_routes.hpp>
#include <components/shipments.hpp>
#include <components/transportation_operations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace shipments {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    ShipmentsComponent* shipments;
    ShipmentRegistryComponent* shipment_registry;
    SettingsComponent* settings;
    ShipmentRoutes* shipment_routes;
    ContainerPlanComponent* container_plan;
    TransportationOperationsComponent* transportation_operations;
    CargoSuggestionsComponent* cargo_suggestions;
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
            .transportation_operations =
                &component_context.FindComponent<TransportationOperationsComponent>(),
            .cargo_suggestions = &component_context.FindComponent<CargoSuggestionsComponent>(),
        });
}

}  // namespace shipments
