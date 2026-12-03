#pragma once
#include <components/bank_accounts.hpp>
#include <components/counterparties.hpp>
#include <components/counterparty_registry.hpp>

#include <components/dadata.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace counterparties {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    CounterpartiesComponent* counterparties;
    CounterpartyRegistry* registry;
    BankAccountsComponent* bank_accounts;
    DaData& dadata;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .counterparties = &component_context.FindComponent<CounterpartiesComponent>(),
            .registry = &component_context.FindComponent<CounterpartyRegistry>(),
            .bank_accounts = &component_context.FindComponent<BankAccountsComponent>(),
            .dadata = component_context.FindComponent<DaData>(),
        });
}

}  // namespace counterparties
