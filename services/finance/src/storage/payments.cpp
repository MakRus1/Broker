#include <converters/invoice.hpp>
#include <converters/payment.hpp>
#include <finance/sql_queries.hpp>
#include <models/invoice_paid_row.hpp>
#include <models/invoice_payment_row.hpp>
#include <models/payment_allocation_row.hpp>
#include <platform/handler_error.hpp>
#include <storage/invoices.hpp>
#include <storage/payments.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::payments {
void Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::pg::PaymentRaw& payment) {
    if (transaction.Execute(sql::kCreatePayment, organization, payment).IsEmpty())
        throw platform::ApiError<409>{
            "revision_conflict", "Платёж уже существует. Обновите карточку"};
}

void Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::pg::PaymentRaw& payment, std::int64_t expected_revision) {
    if (transaction.Execute(sql::kLockPayments, organization, payment.Id).IsEmpty())
        throw platform::ApiError<404>{"payment_not_found", "Платёж не найден"};
    if (transaction.Execute(sql::kUpdatePayment, organization, payment, expected_revision)
            .IsEmpty())
        throw platform::ApiError<409>{"revision_conflict", "Платёж изменён. Обновите карточку"};
}

std::set<boost::uuids::uuid> AllocatedInvoices(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& payment_id) {
    std::set<boost::uuids::uuid> result;
    const auto rows = transaction.Execute(sql::kGetPaymentAllocations, organization, payment_id);
    for (const auto& allocation : rows.AsSetOf<models::PaymentAllocationRow>(pg::kRowTag))
        result.insert(allocation.InvoiceId);
    return result;
}

std::map<boost::uuids::uuid, std::int64_t> PaidByOtherPayments(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& invoice_ids,
    const boost::uuids::uuid& payment_id) {
    std::map<boost::uuids::uuid, std::int64_t> result;
    const auto rows =
        transaction.Execute(sql::kInvoiceOtherPayments, organization, invoice_ids, payment_id);
    for (const auto& row : rows.AsSetOf<models::InvoicePaidRow>(pg::kRowTag))
        result.emplace(row.InvoiceId, row.PaidMinor);
    return result;
}

void ReplaceAllocations(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& payment_id, const domain::Allocations& allocations) {
    transaction.Execute(sql::kDeletePaymentAllocations, organization, payment_id);
    if (allocations.empty())
        return;
    std::vector<boost::uuids::uuid> invoice_ids;
    std::vector<std::int64_t> amounts;
    invoice_ids.reserve(allocations.size());
    amounts.reserve(allocations.size());
    for (const auto& [id, amount] : allocations) {
        invoice_ids.push_back(id);
        amounts.push_back(amount);
    }
    transaction.Execute(
        sql::kCreatePaymentAllocations, organization, payment_id, invoice_ids, amounts);
}

models::PaymentDetails Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    const auto rows = transaction.Execute(sql::kGetPayment, organization, id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"payment_not_found", "Платёж не найден"};
    models::PaymentDetails result;
    result.payment = converters::Convert(rows.AsSingleRow<models::pg::PaymentRaw>());
    for (const auto& row : transaction.Execute(sql::kGetPaymentAllocations, organization, id)) {
        const auto allocation = row.As<models::PaymentAllocationRow>(pg::kRowTag);
        result.allocations.push_back(
            {.amount_minor = allocation.AmountMinor, .invoice_id = allocation.InvoiceId});
        if (!result.payment.archived)
            result.allocated_minor += allocation.AmountMinor;
    }
    result.unallocated_minor = result.payment.amount_minor - result.allocated_minor;
    return result;
}

models::PaymentInvoice FindInvoiceBalance(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::InvoiceBalancePageRequest& request) {
    const auto row = invoices::FindRow(transaction, organization, request.id);
    if (!row.has_value())
        throw platform::ApiError<404>{"invoice_not_found", "Счёт не найден"};
    const auto invoice = converters::Convert(row.value());
    const auto paid = invoices::Paid(transaction, organization, request.id);
    const auto limit = request.limit.value_or(50);
    std::optional<userver::utils::datetime::Date> after_date;
    std::optional<boost::uuids::uuid> after_id;
    if (request.after.has_value()) {
        after_date = request.after.value().payment_date;
        after_id = request.after.value().id;
    }
    const auto rows = transaction.Execute(
        sql::kInvoicePayments, organization, request.id, limit + 1, after_date, after_id);
    std::vector<models::InvoicePayment> payments;
    for (const auto& row : rows) {
        if (payments.size() == static_cast<std::size_t>(limit))
            break;
        const auto allocation = row.As<models::InvoicePaymentRow>(pg::kRowTag);
        payments.push_back({.amount_minor = allocation.AmountMinor,
            .payment = converters::Convert(allocation.Payment)});
    }
    std::optional<models::InvoicePaymentCursor> next_after;
    if (rows.Size() > payments.size()) {
        const auto& last = payments.back().payment;
        next_after = models::InvoicePaymentCursor{.id = last.id, .payment_date = last.payment_date};
    }
    return {.invoice = invoice,
        .next_after = next_after,
        .outstanding_minor = invoice.total_minor - paid,
        .paid_minor = paid,
        .payments = std::move(payments)};
}

std::vector<models::InvoiceBalanceRow> InvoiceCandidates(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization,
    const models::PaymentInvoiceCandidatesRequest& request) {
    return cluster
        ->Execute(pg::ClusterHostType::kMaster, sql::kPaymentInvoiceCandidates, organization,
            models::EnumValue(domain::InvoiceDirectionFor(request.kind)), request.own_company_id,
            request.counterparty_id, request.currency, request.query, request.after,
            request.limit + 1, request.payment_id)
        .AsContainer<std::vector<models::InvoiceBalanceRow>>(pg::kRowTag);
}

std::vector<models::PaymentAvailableRow> Candidates(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::InvoiceRaw& invoice,
    const models::PaymentCandidatesRequest& request) {
    const auto kind = domain::PaymentKindFor(
        models::ParseEnumScalar(invoice.Direction, models::InvoiceDirection{}));
    return transaction
        .Execute(sql::kPaymentCandidates, organization, models::EnumValue(kind),
            invoice.OwnCompanyId, invoice.CounterpartyId, invoice.Currency, request.query,
            request.after, request.limit + 1)
        .AsContainer<std::vector<models::PaymentAvailableRow>>(pg::kRowTag);
}
}  // namespace finance::storage::payments
