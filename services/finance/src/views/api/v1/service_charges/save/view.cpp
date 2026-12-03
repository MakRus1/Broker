#include <components/service_charges.hpp>
#include <domain/money.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <views/api/v1/service_charges/save/view.hpp>

namespace finance::views::api::v1::service_charges::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    const auto& body = request.body;
    const models::ServiceChargeScope scope{
        .shipment_id = body.shipment_id, .transportation_id = body.transportation_id};

    if (scope.transportation_id.has_value() && !scope.shipment_id.has_value())
        throw platform::ApiError<400>{"shipment_required", "Для услуги перевозки нужна поставка"};

    const auto& token = caller.AccessToken();
    try {
        if (scope.transportation_id.has_value()) {
            const auto transportation =
                deps.transportations
                    .ApiV1TransportationsGet(
                        {.body = {.transportation_id = scope.transportation_id.value()}}, token)
                    .transportation;
            if (transportation.shipment_id != scope.shipment_id.value())
                throw platform::ApiError<400>{
                    "wrong_shipment", "Перевозка относится к другой поставке"};
        } else if (scope.shipment_id.has_value()) {
            deps.shipments.ApiV1ShipmentsGet(
                {.body = {.shipment_id = scope.shipment_id.value()}}, token);
        }

        const auto party =
            deps.counterparties
                .ApiV1CounterpartiesGet({.body = {.id = body.counterparty_id}}, token)
                .counterparty;
        if (party.archived && !body.archived)
            throw platform::ApiError<409>{"archived_party", "Выберите действующего контрагента"};
        if (body.contract_id.has_value()) {
            const auto contract =
                deps.contracts.ApiV1ContractsGet({.body = {.id = body.contract_id.value()}}, token)
                    .contract;
            if (contract.counterparty_id != body.counterparty_id)
                throw platform::ApiError<400>{
                    "wrong_contract", "Договор относится к другому контрагенту"};
            if (contract.currency != body.invoice_currency)
                throw platform::ApiError<400>{
                    "contract_currency", "Валюта счёта должна совпадать с валютой договора"};
            if (contract.archived && !body.archived)
                throw platform::ApiError<409>{"archived_contract", "Выберите действующий договор"};
        }
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{
            "forbidden_reference", "Нет доступа к связанным данным услуги"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{
            "reference_not_found", "Связанный объект не найден в организации"};
    }

    domain::ValidateCurrency(body.currency);
    domain::ValidateCurrency(body.invoice_currency);
    const models::ConversionRate exchange_rate = body.manual_invoice_rate_millionths.has_value()
        ? models::ConversionRate{.Millionths = body.manual_invoice_rate_millionths.value(),
              .Date = body.service_date,
              .Source = "manual"}
        : deps.exchange_rates.GetConversionRate(
              body.currency, body.invoice_currency, body.service_date);
    if (body.currency == body.invoice_currency && exchange_rate.Millionths != 1000000)
        throw platform::ApiError<400>{
            "identity_exchange_rate", "Для одинаковых валют курс должен быть равен 1"};

    return Response200{
        .charge = deps.service_charges->SaveServiceCharge(organization, identity, body,
            exchange_rate, caller.HasPermission(permissions::FINANCE_WRITE_INVOICES))};
}
}  // namespace finance::views::api::v1::service_charges::save
