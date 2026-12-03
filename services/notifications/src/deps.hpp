#pragma once
#include <components/event_acceptance.hpp>
#include <components/inbox.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace notifications {

struct Deps : manifest::Deps {
    InboxComponent* inbox;
    EventAcceptanceComponent* event_acceptance;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<InboxComponent>(),
        &component_context.FindComponent<EventAcceptanceComponent>(),
    };
}

}  // namespace notifications
