#pragma once
#include <components/preferences.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace user_preferences {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    PreferencesComponent* preferences;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .preferences = &component_context.FindComponent<PreferencesComponent>(),
        });
}

}  // namespace user_preferences
