#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений финансовых документов: метки, услуги, счета и платежи.
// Подписи полей и формат значений выбирает фронт. Суммы — в минимальных единицах вместе
// с валютой, количество — в тысячных, курс — в миллионных, ставка НДС — в сотых процента.
namespace finance::audit {
using platform::audit::Entity;
using Field = platform::audit::HistoryField;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::FinancialLabel> kFinancialLabel{"financial_label"};
inline constexpr auto kCreateFinancialLabel = kFinancialLabel.Action("create_financial_label");
inline constexpr auto kUpdateFinancialLabel = kFinancialLabel.Action("update_financial_label");

inline constexpr Entity<models::ServiceCharge> kServiceCharge{"service_charge"};
inline constexpr auto kCreateServiceCharge = kServiceCharge.Action("create_service_charge");
inline constexpr auto kUpdateServiceCharge = kServiceCharge.Action("update_service_charge");
inline constexpr auto kImportServiceCharge = kServiceCharge.Action("import_service_charge");

// Снимок счёта — InvoiceDetails: сам счёт в invoice и его услуги в charges.
inline constexpr Entity<models::InvoiceDetails> kInvoice{"invoice"};
inline constexpr auto kCreateInvoice = kInvoice.Action("create_invoice");
inline constexpr auto kUpdateInvoice = kInvoice.Action("update_invoice");
inline constexpr auto kIncludeServiceCharge = kInvoice.Action("include_service_charge");
inline constexpr auto kDetachServiceCharge = kInvoice.Action("detach_service_charge");
inline constexpr auto kReplaceServiceCharge = kInvoice.Action("replace_service_charge");

// Снимок платежа — PaymentDetails: сам платёж в payment и распределение в allocations.
inline constexpr Entity<models::PaymentDetails> kPayment{"payment"};
inline constexpr auto kCreatePayment = kPayment.Action("create_payment");
inline constexpr auto kUpdatePayment = kPayment.Action("update_payment");

inline constexpr Field kChargeFields[] = {
    {.Name = "label_id", .Kind = Kind::Ref, .Lookup = "financial_labels"},
    {.Name = "direction", .Kind = Kind::Code},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "contract_id", .Kind = Kind::Ref, .Lookup = "contracts"},
    {.Name = "shipment_id", .Kind = Kind::Ref, .Lookup = "shipments"},
    {.Name = "transportation_id", .Kind = Kind::Ref, .Lookup = "transportations"},
    {.Name = "quantity_milli", .Kind = Kind::Number, .Scale = 3},
    {.Name = "unit", .Kind = Kind::Code},
    {.Name = "price_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "service_date", .Kind = Kind::Date},
    {.Name = "invoice_currency", .Kind = Kind::Code},
    {.Name = "invoice_rate.rate_millionths", .Kind = Kind::Number, .Scale = 6},
    {.Name = "invoice_rate.date", .Kind = Kind::Date},
    {.Name = "invoice_rate.source", .Kind = Kind::Code},
    {.Name = "price_mode", .Kind = Kind::Code},
    {.Name = "vat_mode", .Kind = Kind::Code},
    {.Name = "vat_rate_basis_points", .Kind = Kind::Number, .Scale = 2},
    {.Name = "net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "total_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "invoice_net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "invoice_currency"},
    {.Name = "invoice_vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "invoice_currency"},
    {.Name = "invoice_total_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "invoice_currency"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
};
inline constexpr Field kInvoiceFields[] = {
    {.Name = "number"},
    {.Name = "direction", .Kind = Kind::Code},
    {.Name = "invoice_date", .Kind = Kind::Date},
    {.Name = "due_date", .Kind = Kind::Date},
    {.Name = "own_company_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "own_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "counterparty_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "contract_id", .Kind = Kind::Ref, .Lookup = "contracts"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "total_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
};
inline constexpr Field kPaymentFields[] = {
    {.Name = "number"},
    {.Name = "kind", .Kind = Kind::Code},
    {.Name = "payment_date", .Kind = Kind::Date},
    {.Name = "own_company_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "own_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "counterparty_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "amount_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "purpose"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
};
// Услуги счёта: изменения их полей, включение и исключение (included) без полей услуги.
inline constexpr platform::audit::HistoryItems kInvoiceCharges{
    .Path = "charges", .Entity = "service_charge", .Fields = kChargeFields, .Contents = false};

// Истории «с ...» включают записи связанных документов (счёт услуги, платёж по счёту);
// что они изменили для читаемого документа, дописывает finance-history.
inline constexpr auto kServiceChargeHistory = kServiceCharge.History(
    {kCreateServiceCharge, kUpdateServiceCharge, kImportServiceCharge}, kChargeFields);
inline constexpr auto kServiceChargeWithInvoicesHistory = kServiceCharge.History(
    {kCreateServiceCharge, kUpdateServiceCharge, kImportServiceCharge, kCreateInvoice,
        kUpdateInvoice, kIncludeServiceCharge, kDetachServiceCharge},
    kChargeFields);
inline constexpr auto kInvoiceHistory =
    kInvoice
        .History({kCreateInvoice, kUpdateInvoice, kIncludeServiceCharge, kDetachServiceCharge,
                     kReplaceServiceCharge},
            kInvoiceFields)
        .Root("invoice")
        .Items(kInvoiceCharges);
inline constexpr auto kInvoiceWithPaymentsHistory =
    kInvoice
        .History({kCreateInvoice, kUpdateInvoice, kIncludeServiceCharge, kDetachServiceCharge,
                     kReplaceServiceCharge, kCreatePayment, kUpdatePayment},
            kInvoiceFields)
        .Root("invoice")
        .Items(kInvoiceCharges);
inline constexpr auto kPaymentHistory =
    kPayment.History({kCreatePayment, kUpdatePayment}, kPaymentFields).Root("payment");
}  // namespace finance::audit
