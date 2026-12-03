#pragma once
#include <components/contract_registry.hpp>
#include <components/contracts.hpp>
#include <components/numbering.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace contracts {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    ContractsComponent* contracts;
    ContractRegistry* registry;
    NumberingComponent* numbering;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .contracts = &component_context.FindComponent<ContractsComponent>(),
            .registry = &component_context.FindComponent<ContractRegistry>(),
            .numbering = &component_context.FindComponent<NumberingComponent>(),
        });
}

}  // namespace contracts
