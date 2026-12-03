#include <algorithm>
#include <components/document_parties.hpp>
#include <converters/invoice_print.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <userver/components/component_context.hpp>

namespace finance {
DocumentPartiesComponent::DocumentPartiesComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      contracts_(context.FindComponent<clients::contracts::Component>().GetClient()) {}

void DocumentPartiesComponent::CheckDocumentParties(
    std::string_view access_token, const models::DocumentPartiesInput& input) const {
    try {
        for (const bool own_company : {true, false}) {
            const auto& id = own_company ? input.OwnCompanyId : input.CounterpartyId;
            const auto party =
                counterparties_.ApiV1CounterpartiesGet({.body = {.id = id}}, access_token)
                    .counterparty;
            if (party.archived && !input.Archived)
                throw platform::ApiError<409>{
                    "archived_party", "Выберите действующие стороны документа"};
            if (own_company && !party.own_company)
                throw platform::ApiError<400>{"not_own_company", "Выберите собственное юрлицо"};
            const auto& account_id =
                own_company ? input.OwnBankAccountId : input.CounterpartyBankAccountId;
            if (account_id) {
                const auto accounts = counterparties_.ApiV1CounterpartiesBankAccountsList(
                    {.body = {.counterparty_id = id}}, access_token);
                const auto account = std::find_if(accounts.items.begin(), accounts.items.end(),
                    [&](const auto& item) { return item.id == *account_id; });
                if (account == accounts.items.end() || account->currency != input.Currency ||
                    (account->archived && !input.Archived))
                    throw platform::ApiError<400>{
                        "invalid_account", "Выберите счёт стороны в валюте документа"};
            }
        }

        if (input.ContractId) {
            const auto contract =
                contracts_.ApiV1ContractsGet({.body = {.id = *input.ContractId}}, access_token)
                    .contract;
            if (contract.own_company_id != input.OwnCompanyId ||
                contract.counterparty_id != input.CounterpartyId ||
                contract.currency != input.Currency)
                throw platform::ApiError<400>{
                    "wrong_contract", "Стороны и валюта должны соответствовать договору"};
            if (contract.archived && !input.Archived)
                throw platform::ApiError<409>{"archived_contract", "Выберите действующий договор"};
        }
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{
            "forbidden_reference", "Нет доступа к сторонам или договору документа"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{
            "reference_not_found", "Сторона или договор не найдены в организации"};
    }
}

models::InvoicePrintData DocumentPartiesComponent::PrepareInvoicePrintData(
    std::string_view token, const models::InvoiceDetails& details) const {
    models::InvoicePrintData data;
    data.invoice = details.invoice;
    data.charges = details.charges;

    try {
        data.supplier = converters::ConvertPrintParty(
            counterparties_
                .ApiV1CounterpartiesGet({.body = {.id = data.invoice.own_company_id}}, token)
                .counterparty);
        data.customer = converters::ConvertPrintParty(
            counterparties_
                .ApiV1CounterpartiesGet({.body = {.id = data.invoice.counterparty_id}}, token)
                .counterparty);
        if (data.invoice.own_bank_account_id.has_value()) {
            const auto accounts = counterparties_.ApiV1CounterpartiesBankAccountsList(
                {.body = {.counterparty_id = data.invoice.own_company_id}}, token);
            const auto found = std::find_if(
                accounts.items.begin(), accounts.items.end(), [&](const auto& account) {
                    return account.id == data.invoice.own_bank_account_id.value();
                });
            if (found == accounts.items.end() || found->currency != data.invoice.currency)
                throw platform::ApiError<409>{"invalid_print_account",
                    "Банковские реквизиты счёта недоступны или имеют другую валюту"};
            data.supplier_bank = converters::ConvertPrintBank(*found);
        }
        if (data.invoice.contract_id.has_value())
            data.contract_number =
                contracts_
                    .ApiV1ContractsGet({.body = {.id = data.invoice.contract_id.value()}}, token)
                    .contract.number;
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{
            "forbidden_reference", "Нет доступа к реквизитам для печатной формы"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{
            "reference_not_found", "Реквизиты для печатной формы не найдены"};
    }
    return data;
}
}  // namespace finance
