#pragma once
#include <components/cargo_suggestions.hpp>
#include <components/container_plan.hpp>
#include <components/settings.hpp>
#include <components/shipments.hpp>
#include <components/transportations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace logistics {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    ShipmentsComponent* shipments;
    SettingsComponent* settings;
    ContainerPlanComponent* container_plan;
    CargoSuggestionsComponent* cargo_suggestions;
    TransportationsComponent* transportations;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .shipments = &component_context.FindComponent<ShipmentsComponent>(),
            .settings = &component_context.FindComponent<SettingsComponent>(),
            .container_plan = &component_context.FindComponent<ContainerPlanComponent>(),
            .cargo_suggestions = &component_context.FindComponent<CargoSuggestionsComponent>(),
            .transportations = &component_context.FindComponent<TransportationsComponent>(),
        });
}

}  // namespace logistics
