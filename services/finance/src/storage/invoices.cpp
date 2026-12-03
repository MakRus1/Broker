#include <converters/invoice.hpp>
#include <finance/sql_queries.hpp>
#include <platform/handler_error.hpp>
#include <storage/financial_labels.hpp>
#include <storage/invoices.hpp>

namespace finance::storage::invoices {
namespace {
namespace sql = finance::sql;

std::vector<models::pg::ServiceChargeRaw> LoadCharges(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kGetInvoiceServiceCharges, organization, id)
        .AsContainer<std::vector<models::pg::ServiceChargeRaw>>();
}

models::InvoiceDetails ToDetails(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const domain::Invoice& invoice) {
    models::InvoiceDetails result;
    result.charges.reserve(invoice.Charges.size());
    for (const auto& charge : invoice.Charges)
        result.charges.push_back(converters::Convert(charge));
    financial_labels::NameCharges(transaction, organization, result.charges);
    result.invoice = converters::Convert(invoice.Row);
    return result;
}
}  // namespace

std::vector<models::pg::InvoiceRaw> LockRows(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    return transaction.Execute(sql::kLockInvoices, organization, ids)
        .AsContainer<std::vector<models::pg::InvoiceRaw>>();
}

std::vector<domain::Invoice> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    const auto rows = LockRows(transaction, organization, ids);
    std::vector<domain::Invoice> result;
    result.reserve(rows.size());
    for (const auto& row : rows) {
        result.push_back(domain::Invoice{.Row = row,
            .Charges = LoadCharges(transaction, organization, row.Id),
            .PaidMinor = Paid(transaction, organization, row.Id),
            .StoredRevision = row.Revision});
    }
    return result;
}

domain::Invoice Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    auto locked = Lock(transaction, organization, std::vector{id});
    if (locked.empty())
        throw platform::ApiError<404>{"invoice_not_found", "Счёт не найден"};
    return std::move(locked.front());
}

std::optional<models::pg::InvoiceRaw> FindRow(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kGetInvoice, organization, id)
        .AsOptionalSingleRow<models::pg::InvoiceRaw>();
}

models::InvoiceDetails Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    const auto rows = transaction.Execute(sql::kGetInvoice, organization, id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"invoice_not_found", "Счёт не найден"};
    domain::Invoice invoice;
    invoice.Row = rows.AsSingleRow<models::pg::InvoiceRaw>();
    invoice.Charges = LoadCharges(transaction, organization, id);
    return ToDetails(transaction, organization, invoice);
}

std::int64_t Paid(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kInvoicePaid, organization, id).AsSingleRow<std::int64_t>();
}

std::optional<boost::uuids::uuid> AssignedInvoice(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& service_charge_id) {
    return transaction
        .Execute(sql::kServiceChargeInvoiceAssignment, organization, service_charge_id)
        .AsOptionalSingleRow<boost::uuids::uuid>();
}

models::InvoiceDetails Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    domain::Invoice& invoice) {
    const auto saved = invoice.StoredRevision == 0
        ? transaction.Execute(sql::kCreateInvoice, organization, invoice.Row)
        : transaction.Execute(
              sql::kUpdateInvoice, organization, invoice.Row, invoice.StoredRevision);
    if (saved.IsEmpty())
        throw platform::ApiError<409>{"revision_conflict", "Счёт изменён. Обновите карточку"};
    invoice.Row = saved.AsSingleRow<models::pg::InvoiceRaw>();
    invoice.StoredRevision = invoice.Row.Revision;
    return ToDetails(transaction, organization, invoice);
}

void ReplaceCharges(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const domain::Invoice& invoice) {
    transaction.Execute(sql::kDeleteInvoiceServiceCharges, organization, invoice.Row.Id,
        std::optional<boost::uuids::uuid>{});
    transaction.Execute(sql::kCreateInvoiceServiceCharge, organization, invoice.Row.Id,
        invoice.Charges, invoice.Row.Archived);
}

void AddCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const models::pg::ServiceChargeRaw& charge) {
    transaction.Execute(
        sql::kCreateInvoiceServiceCharge, organization, invoice_id, std::vector{charge}, false);
}

void UpdateCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const models::pg::ServiceChargeRaw& charge) {
    transaction.Execute(
        sql::kUpdateInvoiceServiceCharge, organization, invoice_id, charge.Id, charge);
}

void RemoveCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const boost::uuids::uuid& service_charge_id) {
    transaction.Execute(sql::kDeleteInvoiceServiceCharges, organization, invoice_id,
        std::optional{service_charge_id});
}

std::int64_t NextNumber(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& direction, int period) {
    return transaction.Execute(sql::kNextDocumentNumber, organization, direction, period)
        .AsSingleRow<std::int64_t>();
}

bool AnyChargeInOtherInvoice(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::vector<boost::uuids::uuid>& service_charge_ids,
    const boost::uuids::uuid& invoice_id) {
    return !transaction
                .Execute(sql::kConflictingInvoiceServiceCharges, organization, service_charge_ids,
                    invoice_id)
                .IsEmpty();
}

std::vector<models::ServiceCharge> ListChargeCandidates(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListInvoiceCandidatesRequest& request) {
    auto result = converters::ConvertServiceCharges(
        cluster->Execute(pg::ClusterHostType::kSlave, sql::kListInvoiceCandidates, organization,
            models::EnumValue(domain::ServiceChargeDirectionFor(request.direction)),
            request.counterparty_id, request.currency, request.contract_id, request.invoice_id,
            request.after, static_cast<std::int32_t>(request.limit + 1)));
    financial_labels::NameCharges(cluster, organization, result);
    return result;
}
}  // namespace finance::storage::invoices
