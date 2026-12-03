#pragma once
#include <components/preferences.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace user_preferences {

struct Deps : manifest::Deps {
    PreferencesComponent* preferences;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<PreferencesComponent>(),
    };
}

}  // namespace user_preferences
