#pragma once
#include <components/locations.hpp>
#include <components/railway_stations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace transport_locations {

struct Deps : manifest::Deps {
    LocationsComponent* locations;
    RailwayStationsComponent* stations;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<LocationsComponent>(),
        &component_context.FindComponent<RailwayStationsComponent>(),
    };
}

}  // namespace transport_locations
