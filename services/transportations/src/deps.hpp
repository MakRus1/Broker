#pragma once
#include <components/actuals.hpp>
#include <components/route_integrations.hpp>
#include <components/routes.hpp>
#include <components/transportation_registry.hpp>
#include <components/transportations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace transportations {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    TransportationsComponent* transportations;
    RoutesComponent* routes;
    ActualsComponent* actuals;
    TransportationRegistry* transportation_registry;
    RouteIntegrations* route_integrations;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .transportations = &component_context.FindComponent<TransportationsComponent>(),
            .routes = &component_context.FindComponent<RoutesComponent>(),
            .actuals = &component_context.FindComponent<ActualsComponent>(),
            .transportation_registry = &component_context.FindComponent<TransportationRegistry>(),
            .route_integrations = &component_context.FindComponent<RouteIntegrations>(),
        });
}

}  // namespace transportations
