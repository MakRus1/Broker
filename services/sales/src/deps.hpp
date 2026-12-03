#pragma once
#include <components/sales_history.hpp>
#include <components/sales_registry.hpp>

#include <components/cards.hpp>
#include <components/contacts.hpp>
#include <components/inquiries.hpp>
#include <components/proposals.hpp>
#include <components/settings.hpp>

#include <components/rfq.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace sales {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    SalesRegistry* registry;
    SalesHistoryComponent* history;
    CardsComponent* cards;
    ContactsComponent* contacts;
    InquiriesComponent* inquiries;
    ProposalsComponent* proposals;
    SettingsComponent* settings;
    RfqComponent* rfq;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .registry = &component_context.FindComponent<SalesRegistry>(),
            .history = &component_context.FindComponent<SalesHistoryComponent>(),
            .cards = &component_context.FindComponent<CardsComponent>(),
            .contacts = &component_context.FindComponent<ContactsComponent>(),
            .inquiries = &component_context.FindComponent<InquiriesComponent>(),
            .proposals = &component_context.FindComponent<ProposalsComponent>(),
            .settings = &component_context.FindComponent<SettingsComponent>(),
            .rfq = &component_context.FindComponent<RfqComponent>(),
        });
}

}  // namespace sales
