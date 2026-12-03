#pragma once
#include <components/event_acceptance.hpp>
#include <components/inbox.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace notifications {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    InboxComponent* inbox;
    EventAcceptanceComponent* event_acceptance;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .inbox = &component_context.FindComponent<InboxComponent>(),
            .event_acceptance = &component_context.FindComponent<EventAcceptanceComponent>(),
        });
}

}  // namespace notifications
