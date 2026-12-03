#pragma once
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace contract_service {
struct Deps : manifest::Deps {};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
    };
}
}  // namespace contract_service
