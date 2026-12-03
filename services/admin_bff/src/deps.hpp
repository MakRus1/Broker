#pragma once

#include <components/session.hpp>
#include <manifest/deps.hpp>
#include <platform/browser/sessions.hpp>
#include <userver/components/component_context.hpp>

namespace admin_bff {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    AdminSessionComponent& admin_session;
    platform::browser::Sessions* sessions;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .admin_session = component_context.FindComponent<AdminSessionComponent>(),
            .sessions = &component_context.FindComponent<platform::browser::Sessions>(),
        });
}

}  // namespace admin_bff
