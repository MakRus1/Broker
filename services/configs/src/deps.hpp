#pragma once

#include <components/config_store.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace configs {

struct Deps : manifest::Deps {
    ConfigStore* store;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<ConfigStore>(),
    };
}

}  // namespace configs
