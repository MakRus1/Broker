#pragma once
#include <components/actuals.hpp>
#include <components/route_integrations.hpp>
#include <components/routes.hpp>
#include <components/transportation_registry.hpp>
#include <components/transportations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace transportations {

struct Deps : manifest::Deps {
    TransportationsComponent* transportations;
    RoutesComponent* routes;
    ActualsComponent* actuals;
    TransportationRegistry* transportation_registry;
    RouteIntegrations* route_integrations;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<TransportationsComponent>(),
        &component_context.FindComponent<RoutesComponent>(),
        &component_context.FindComponent<ActualsComponent>(),
        &component_context.FindComponent<TransportationRegistry>(),
        &component_context.FindComponent<RouteIntegrations>(),

    };
}

}  // namespace transportations
