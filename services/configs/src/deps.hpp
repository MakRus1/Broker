#pragma once

#include <components/config_store.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace configs {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    ConfigStore* store;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .store = &component_context.FindComponent<ConfigStore>(),
        });
}

}  // namespace configs
