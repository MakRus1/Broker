#pragma once
#include <boost/uuid/uuid.hpp>
#include <domain/payment.hpp>
#include <models/invoice_balance_row.hpp>
#include <models/payment_available_row.hpp>
#include <openapi/models.hpp>
#include <set>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL платежа: сохранение, блокировка, распределение и чтение. Правила — в domain/payment.hpp.
namespace finance::storage::payments {
namespace pg = userver::storages::postgres;

// Создаёт платёж; если он уже есть — 409 revision_conflict.
void Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::pg::PaymentRaw& payment);
// Блокирует платёж и сохраняет изменения при неизменной редакции.
// Нет платежа — 404 payment_not_found, редакция изменилась — 409 revision_conflict.
void Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::pg::PaymentRaw& payment, std::int64_t expected_revision);

// Счета, на которые платёж распределён сейчас.
std::set<boost::uuids::uuid> AllocatedInvoices(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& payment_id);
// Сколько оплачено по счетам другими неархивными платежами.
std::map<boost::uuids::uuid, std::int64_t> PaidByOtherPayments(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& invoice_ids,
    const boost::uuids::uuid& payment_id);
// Заменяет распределение платежа.
void ReplaceAllocations(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& payment_id, const domain::Allocations& allocations);

// Платёж с распределением; если его нет — 404 payment_not_found.
models::PaymentDetails Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Счёт с оплатами и остатком; если его нет — 404 invoice_not_found.
models::PaymentInvoice FindInvoiceBalance(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::InvoiceBalancePageRequest& request);

// Счета, на которые можно распределить платёж: страница на limit + 1 строку.
std::vector<models::InvoiceBalanceRow> InvoiceCandidates(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::PaymentInvoiceCandidatesRequest& request);
// Платежи с нераспределённым остатком для счёта: страница на limit + 1 строку.
std::vector<models::PaymentAvailableRow> Candidates(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::InvoiceRaw& invoice,
    const models::PaymentCandidatesRequest& request);
}  // namespace finance::storage::payments
