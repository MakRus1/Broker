#pragma once
#include <components/document_parties.hpp>
#include <components/financial_history.hpp>
#include <components/financial_labels.hpp>
#include <components/invoices.hpp>
#include <components/payments.hpp>
#include <components/service_charges.hpp>
#include <components/settings.hpp>
#include <components/settlements.hpp>

#include <components/exchange_rates.hpp>
#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace finance {

struct Deps : manifest::Deps {
    DocumentPartiesComponent* document_parties;
    FinancialLabelsComponent* financial_labels;
    ServiceChargesComponent* service_charges;
    InvoicesComponent* invoices;
    PaymentsComponent* payments;
    SettingsComponent* settings;
    SettlementsComponent* settlements;
    FinancialHistoryComponent* history;
    ExchangeRates& exchange_rates;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<DocumentPartiesComponent>(),
        &component_context.FindComponent<FinancialLabelsComponent>(),
        &component_context.FindComponent<ServiceChargesComponent>(),
        &component_context.FindComponent<InvoicesComponent>(),
        &component_context.FindComponent<PaymentsComponent>(),
        &component_context.FindComponent<SettingsComponent>(),
        &component_context.FindComponent<SettlementsComponent>(),
        &component_context.FindComponent<FinancialHistoryComponent>(),
        component_context.FindComponent<ExchangeRates>(),
    };
}

}  // namespace finance
