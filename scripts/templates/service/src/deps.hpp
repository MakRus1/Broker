#pragma once

#include <userver/components/component_context.hpp>

#include <manifest/deps.hpp>

namespace broker {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context, Components{});
}

}  // namespace broker
