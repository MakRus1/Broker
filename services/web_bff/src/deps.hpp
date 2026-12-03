#pragma once
#include <components/cities.hpp>
#include <components/preferences.hpp>

#include <manifest/deps.hpp>
#include <platform/browser/sessions.hpp>
#include <userver/components/component_context.hpp>

namespace web_bff {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    Cities& cities;
    PreferencesComponent& preferences;
    platform::browser::Sessions* sessions;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .cities = component_context.FindComponent<Cities>(),
            .preferences = component_context.FindComponent<PreferencesComponent>(),
            .sessions = &component_context.FindComponent<platform::browser::Sessions>(),
        });
}

}  // namespace web_bff
