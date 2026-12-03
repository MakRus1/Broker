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

struct Deps : manifest::Deps {
    SalesRegistry* registry;
    SalesHistoryComponent* history;
    CardsComponent* cards;
    ContactsComponent* contacts;
    InquiriesComponent* inquiries;
    ProposalsComponent* proposals;
    SettingsComponent* settings;
    RfqComponent* rfq;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<SalesRegistry>(),
        &component_context.FindComponent<SalesHistoryComponent>(),
        &component_context.FindComponent<CardsComponent>(),
        &component_context.FindComponent<ContactsComponent>(),
        &component_context.FindComponent<InquiriesComponent>(),
        &component_context.FindComponent<ProposalsComponent>(),
        &component_context.FindComponent<SettingsComponent>(),
        &component_context.FindComponent<RfqComponent>(),
    };
}

}  // namespace sales
