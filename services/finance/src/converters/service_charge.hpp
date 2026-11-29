#pragma once
#include <converters/financial_label.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/service_charge_invoice_row.hpp>
#include <userver/storages/postgres/result_set.hpp>

namespace finance::converters {
inline models::ServiceCharge Convert(const models::pg::ServiceChargeRaw& value) {
    models::ServiceCharge result;
    result.id = value.Id;
    result.shipment_id = value.ShipmentId;
    result.transportation_id = value.TransportationId;
    result.label_id = value.LabelId;
    result.label_name = value.LabelName;
    result.direction = models::ParseEnumScalar(value.Direction, models::ServiceChargeDirection{});
    result.unit = models::ParseEnumScalar(value.Unit, models::FinancialLabelUnit{});
    result.counterparty_id = value.CounterpartyId;
    result.counterparty_name = value.CounterpartyName;
    result.contract_id = value.ContractId;
    result.contract_number = value.ContractNumber;
    result.quantity_milli = value.QuantityMilli;
    result.price_minor = value.PriceMinor;
    result.currency = value.Currency;
    result.service_date = value.ServiceDate;
    result.invoice_currency = value.InvoiceCurrency;
    result.invoice_rate = {.date = value.InvoiceRateDate,
        .rate_millionths = value.InvoiceRateMillionths,
        .source = models::ParseEnumScalar(value.InvoiceRateSource, models::ExchangeRate_source{})};
    result.invoice_net_minor = value.InvoiceNetMinor;
    result.invoice_vat_minor = value.InvoiceVatMinor;
    result.invoice_total_minor = value.InvoiceTotalMinor;
    result.vat_mode = models::ParseEnumScalar(value.VatMode, models::VatMode{});
    result.vat_rate_basis_points = value.VatRateBasisPoints;
    result.net_minor = value.NetMinor;
    result.vat_minor = value.VatMinor;
    result.total_minor = value.TotalMinor;
    result.note = value.Note;
    result.archived = value.Archived;
    result.revision = value.Revision;
    result.price_mode = models::ParseEnumScalar(value.PriceMode, models::PriceMode{});
    return result;
}

namespace pg = userver::storages::postgres;

inline std::vector<models::ServiceCharge> ConvertServiceCharges(const pg::ResultSet& rows) {
    std::vector<models::ServiceCharge> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<models::pg::ServiceChargeRaw>())
        result.push_back(converters::Convert(row));
    return result;
}

inline std::vector<boost::uuids::uuid> ServiceChargeIds(
    const std::vector<models::ServiceCharge>& items) {
    std::vector<boost::uuids::uuid> result;
    result.reserve(items.size());
    for (const auto& charge : items)
        result.push_back(charge.id);
    return result;
}

// Строки sql::kListServiceChargeInvoices.
inline std::vector<models::ServiceChargeInvoice> ConvertServiceChargeInvoices(
    const pg::ResultSet& rows) {
    std::vector<models::ServiceChargeInvoice> result;
    for (const auto& row : rows) {
        const auto assignment = row.As<models::ServiceChargeInvoiceRow>(pg::kRowTag);
        result.push_back(models::ServiceChargeInvoice{
            .direction = models::ParseEnumScalar(assignment.Direction, models::InvoiceDirection{}),
            .invoice_date = assignment.InvoiceDate,
            .invoice_id = assignment.InvoiceId,
            .number = assignment.Number,
            .read_only = assignment.ReadOnly,
            .service_charge_id = assignment.ServiceChargeId});
    }
    return result;
}
}  // namespace finance::converters
