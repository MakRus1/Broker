#pragma once
#include <components/contract_registry.hpp>
#include <components/contracts.hpp>
#include <components/numbering.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace contracts {

struct Deps : manifest::Deps {
    ContractsComponent* contracts;
    ContractRegistry* registry;
    NumberingComponent* numbering;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<ContractsComponent>(),
        &component_context.FindComponent<ContractRegistry>(),
        &component_context.FindComponent<NumberingComponent>(),
    };
}

}  // namespace contracts
