#pragma once

#include <components/session.hpp>
#include <manifest/deps.hpp>
#include <platform/browser/sessions.hpp>
#include <userver/components/component_context.hpp>

namespace admin_bff {

struct Deps : manifest::Deps {
    AdminSessionComponent& admin_session;
    platform::browser::Sessions* sessions;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        component_context.FindComponent<AdminSessionComponent>(),
        &component_context.FindComponent<platform::browser::Sessions>(),
    };
}

}  // namespace admin_bff
