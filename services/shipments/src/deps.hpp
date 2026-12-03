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

struct Deps : manifest::Deps {
    ShipmentsComponent* shipments;
    ShipmentRegistryComponent* shipment_registry;
    SettingsComponent* settings;
    ShipmentRoutes* shipment_routes;
    ContainerPlanComponent* container_plan;
    TransportationOperationsComponent* transportation_operations;
    CargoSuggestionsComponent* cargo_suggestions;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<ShipmentsComponent>(),
        &component_context.FindComponent<ShipmentRegistryComponent>(),
        &component_context.FindComponent<SettingsComponent>(),
        &component_context.FindComponent<ShipmentRoutes>(),
        &component_context.FindComponent<ContainerPlanComponent>(),
        &component_context.FindComponent<TransportationOperationsComponent>(),
        &component_context.FindComponent<CargoSuggestionsComponent>(),

    };
}

}  // namespace shipments
