#pragma once
#include <components/bank_accounts.hpp>
#include <components/counterparties.hpp>
#include <components/counterparty_registry.hpp>

#include <components/dadata.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace counterparties {

struct Deps : manifest::Deps {
    CounterpartiesComponent* counterparties;
    CounterpartyRegistry* registry;
    BankAccountsComponent* bank_accounts;
    DaData& dadata;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<CounterpartiesComponent>(),
        &component_context.FindComponent<CounterpartyRegistry>(),
        &component_context.FindComponent<BankAccountsComponent>(),
        component_context.FindComponent<DaData>(),
    };
}

}  // namespace counterparties
