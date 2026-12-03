#pragma once
#include <converters/financial_label.hpp>
#include <domain/money.hpp>
#include <models/conversion_rate.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <platform/charge_amounts.hpp>
#include <platform/date_validation.hpp>

namespace finance::converters {

inline models::pg::ServiceChargeRaw ToServiceCharge(const models::SaveServiceChargeRequest& value,
    const models::FinancialLabel& label, const models::ConversionRate& exchange_rate) {
    if (value.expected_revision == std::numeric_limits<std::int64_t>::max())
        throw platform::ApiError<400>{"invalid_revision", "Некорректная редакция услуги"};
    if (label.archived && !value.archived)
        throw platform::ApiError<409>{"archived_label", "Выберите действующую финансовую метку"};
    if (label.direction != models::FinancialLabelDirection::Both &&
        models::EnumValue(label.direction) != models::EnumValue(value.direction))
        throw platform::ApiError<400>{
            "wrong_direction", "Метка не подходит для выбранного направления"};
    if (!platform::IsCalendarDateInRange(
            value.service_date, std::chrono::year{1900} / 1 / 1, std::chrono::year{9999} / 12 / 31))
        throw platform::ApiError<400>{
            "invalid_service_date", "Укажите дату услуги не раньше 01.01.1900"};
    domain::ValidateCurrency(value.currency);
    domain::ValidateCurrency(value.invoice_currency);
    const auto amounts = platform::CalculateChargeAmounts(value.quantity_milli, value.price_minor,
        value.price_mode == models::PriceMode::Gross, value.vat_mode == models::VatMode::Exempt,
        value.vat_rate_basis_points);
    const auto invoice_net = domain::ConvertAmount(amounts.Net, exchange_rate.Millionths);
    const auto invoice_total = domain::ConvertAmount(amounts.Total, exchange_rate.Millionths);
    auto note = value.note;
    if (note.has_value()) {
        note = userver::utils::text::Trim(note.value());
        if (note.value().empty())
            note.reset();
    }
    return {
        .Id = value.id,
        .ShipmentId = value.shipment_id,
        .TransportationId = value.transportation_id,
        .LabelId = value.label_id,
        .Direction = models::EnumValue(value.direction),
        .Unit = models::EnumValue(value.unit),
        .CounterpartyId = value.counterparty_id,
        .ContractId = value.contract_id,
        .QuantityMilli = value.quantity_milli,
        .PriceMinor = value.price_minor,
        .Currency = value.currency,
        .VatMode = models::EnumValue(value.vat_mode),
        .VatRateBasisPoints = value.vat_rate_basis_points.has_value()
            ? std::optional{static_cast<std::int32_t>(value.vat_rate_basis_points.value())}
            : std::nullopt,
        .NetMinor = amounts.Net,
        .VatMinor = amounts.Vat,
        .TotalMinor = amounts.Total,
        .Note = note,
        .Archived = value.archived,
        .Revision = value.expected_revision + 1,
        .PriceMode = models::EnumValue(value.price_mode),
        .ServiceDate = value.service_date,
        .InvoiceCurrency = value.invoice_currency,
        .InvoiceRateMillionths = exchange_rate.Millionths,
        .InvoiceRateDate = exchange_rate.Date,
        .InvoiceRateSource = exchange_rate.Source,
        .InvoiceNetMinor = invoice_net,
        .InvoiceVatMinor = invoice_total - invoice_net,
        .InvoiceTotalMinor = invoice_total,
    };
}
}  // namespace finance::converters
