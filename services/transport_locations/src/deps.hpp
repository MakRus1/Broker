#pragma once
#include <components/locations.hpp>
#include <components/railway_stations.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace transport_locations {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    LocationsComponent* locations;
    RailwayStationsComponent* stations;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .locations = &component_context.FindComponent<LocationsComponent>(),
            .stations = &component_context.FindComponent<RailwayStationsComponent>(),
        });
}

}  // namespace transport_locations
