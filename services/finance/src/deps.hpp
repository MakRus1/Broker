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

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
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

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .document_parties = &component_context.FindComponent<DocumentPartiesComponent>(),
            .financial_labels = &component_context.FindComponent<FinancialLabelsComponent>(),
            .service_charges = &component_context.FindComponent<ServiceChargesComponent>(),
            .invoices = &component_context.FindComponent<InvoicesComponent>(),
            .payments = &component_context.FindComponent<PaymentsComponent>(),
            .settings = &component_context.FindComponent<SettingsComponent>(),
            .settlements = &component_context.FindComponent<SettlementsComponent>(),
            .history = &component_context.FindComponent<FinancialHistoryComponent>(),
            .exchange_rates = component_context.FindComponent<ExchangeRates>(),
        });
}

}  // namespace finance
