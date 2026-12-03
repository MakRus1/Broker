#pragma once
#include <components/cities.hpp>
#include <components/preferences.hpp>

#include <manifest/deps.hpp>
#include <platform/browser/sessions.hpp>
#include <userver/components/component_context.hpp>

namespace web_bff {

struct Deps : manifest::Deps {
    Cities& cities;
    PreferencesComponent& preferences;
    platform::browser::Sessions* sessions;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        component_context.FindComponent<Cities>(),
        component_context.FindComponent<PreferencesComponent>(),
        &component_context.FindComponent<platform::browser::Sessions>(),
    };
}

}  // namespace web_bff
