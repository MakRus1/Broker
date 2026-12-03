#include <audit/actions.hpp>
#include <components/payments.hpp>
#include <converters/payment.hpp>
#include <domain/payment.hpp>
#include <models/invoice_balance_row.hpp>
#include <models/payment_available_row.hpp>
#include <models/pg/invoice_raw.hpp>
#include <models/pg/payment_raw.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry_read.hpp>
#include <registry/payment_query.hpp>
#include <storage/invoices.hpp>
#include <storage/payments.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance {
namespace pg = userver::storages::postgres;

PaymentsComponent::PaymentsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::PaymentDetails PaymentsComponent::SavePayment(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SavePaymentRequest& request,
    models::pg::PaymentRaw value) const {
    const auto& body = request;
    const auto allocations = domain::ReadAllocations(value.AmountMinor, body.allocations);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Оплата счетов до изменения: счета, где она поменяется, увидят платёж в своей истории.
    const auto paid_before = body.expected_revision == 0
        ? domain::Allocations{}
        : domain::EffectiveAllocations(
              storage::payments::Find(transaction, organization, value.Id));
    // Платёж блокируется первым, затем все затронутые счета — в едином порядке.
    if (body.expected_revision == 0)
        storage::payments::Create(transaction, organization, value);
    else
        storage::payments::Update(transaction, organization, value, body.expected_revision);
    auto affected = storage::payments::AllocatedInvoices(transaction, organization, value.Id);
    for (const auto& [id, amount] : allocations)
        affected.insert(id);
    const std::vector<boost::uuids::uuid> invoice_ids{affected.begin(), affected.end()};
    const auto invoices = storage::invoices::LockRows(transaction, organization, invoice_ids);
    if (invoices.size() != invoice_ids.size())
        throw platform::ApiError<404>{"invoice_not_found", "Счёт не найден в организации"};

    if (!value.Archived && !allocations.empty()) {
        const auto paid = storage::payments::PaidByOtherPayments(
            transaction, organization, invoice_ids, value.Id);
        for (const auto& invoice : invoices) {
            const auto amount = allocations.find(invoice.Id);
            if (amount == allocations.end())
                continue;
            const auto other = paid.find(invoice.Id);
            domain::RequireAllocatable(
                value, invoice, amount->second, other == paid.end() ? 0 : other->second);
        }
    }
    storage::payments::ReplaceAllocations(transaction, organization, value.Id, allocations);
    auto result = storage::payments::Find(transaction, organization, body.id);
    platform::audit::Record(transaction, organization, identity,
        body.expected_revision == 0 ? audit::kCreatePayment : audit::kUpdatePayment,
        result.payment.id, result.payment.revision, request, result,
        domain::ChangedInvoices(paid_before, domain::EffectiveAllocations(result)));
    transaction.Commit();
    return result;
}

models::PaymentDetails PaymentsComponent::FindPayment(
    const boost::uuids::uuid& organization, const models::InvoiceBalanceRequest& request) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    auto result = storage::payments::Find(transaction, organization, request.id);
    transaction.Commit();
    return result;
}

models::PaymentListResult PaymentsComponent::ListPayments(
    const boost::uuids::uuid& organization, const models::ListPaymentsRequest& request) const {
    const auto page = platform::registry::ReadPage<models::PaymentRegistryRow>(cluster_,
        registry_query::payments::kRegistry, request, organization,
        [](const auto& row) { return row.Payment.Id; });
    return models::PaymentListResult{
        .items = converters::Convert(page.Rows), .next_cursor = page.NextCursor};
}

models::PaymentFilterValuesResult PaymentsComponent::GetPaymentFilterValues(
    const boost::uuids::uuid& organization,
    const models::PaymentFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::PaymentFilterValuesResult>(
        cluster_, registry_query::payments::kRegistry, request, organization);
}

models::PaymentInvoiceCandidatesResult PaymentsComponent::ListInvoiceCandidates(
    const boost::uuids::uuid& organization,
    const models::PaymentInvoiceCandidatesRequest& request) const {
    const auto& body = request;
    const auto rows = storage::payments::InvoiceCandidates(cluster_, organization, body);
    models::PaymentInvoiceCandidatesResult result;
    for (std::size_t index = 0; index < rows.size() && index < static_cast<std::size_t>(body.limit);
         ++index) {
        const auto& balance = rows[index];
        const auto invoice = converters::Convert(balance.Invoice);
        result.items.push_back({.invoice = invoice,
            .outstanding_minor = invoice.total_minor - balance.PaidMinor,
            .paid_minor = balance.PaidMinor,
            .payments = {}});
    }
    if (rows.size() > static_cast<std::size_t>(body.limit))
        result.next_after = result.items.back().invoice.id;
    return result;
}

models::PaymentInvoice PaymentsComponent::GetInvoiceBalance(
    const boost::uuids::uuid& organization, const models::InvoiceBalanceRequest& request) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    auto result = storage::payments::FindInvoiceBalance(transaction, organization, request.id);
    transaction.Commit();
    return result;
}

models::AvailablePayments PaymentsComponent::ListPaymentCandidates(
    const boost::uuids::uuid& organization, const models::PaymentCandidatesRequest& request) const {
    const auto& body = request;
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto invoice = storage::invoices::FindRow(transaction, organization, body.invoice_id);
    if (!invoice.has_value())
        throw platform::ApiError<404>{"invoice_not_found", "Счёт не найден"};
    if (invoice->Archived)
        throw platform::ApiError<409>{"invoice_archived", "Счёт находится в архиве"};
    const auto rows = storage::payments::Candidates(transaction, organization, *invoice, body);
    models::AvailablePayments response;
    for (std::size_t index = 0; index < rows.size() && index < static_cast<std::size_t>(body.limit);
         ++index) {
        const auto& available = rows[index];
        response.items.push_back({.payment = converters::Convert(available.Payment),
            .unallocated_minor = available.AvailableMinor});
    }
    if (rows.size() > static_cast<std::size_t>(body.limit))
        response.next_after = response.items.back().payment.id;
    transaction.Commit();
    return response;
}

}  // namespace finance
