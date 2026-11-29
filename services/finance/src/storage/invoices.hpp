#pragma once
#include <boost/uuid/uuid.hpp>
#include <domain/invoice.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <platform/auth/identity.hpp>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL счёта: блокировка, чтение, сохранение, состав и история. Правил здесь нет, они
// в domain/invoice.hpp. Транзакцию открывает и коммитит сценарий.
namespace finance::storage::invoices {
namespace pg = userver::storages::postgres;

// Блокирует строки счетов в едином порядке по id, без состава и оплат.
// Счета, которых нет в организации, пропускаются.
std::vector<models::pg::InvoiceRaw> LockRows(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids);
// Блокирует счета в едином порядке по id и читает их состав и сумму оплат.
// Счета, которых нет в организации, пропускаются.
std::vector<domain::Invoice> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids);
// То же для одного счёта; если его нет — 404 invoice_not_found.
domain::Invoice Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Строка счёта без блокировки.
std::optional<models::pg::InvoiceRaw> FindRow(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Счёт с составом для чтения; если его нет — 404 invoice_not_found.
models::InvoiceDetails Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Сумма распределённых на счёт оплат из неархивных платежей.
std::int64_t Paid(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Счёт, в который сейчас включена услуга.
std::optional<boost::uuids::uuid> AssignedInvoice(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& service_charge_id);

// Сохраняет новый счёт, если StoredRevision == 0, иначе изменения при неизменной редакции,
// и пишет редакцию в историю. Если счёт уже есть или изменён — 409 revision_conflict.
models::InvoiceDetails Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    domain::Invoice& invoice, const platform::auth::Identity& identity);

// Следующий номер счёта в последовательности направления и периода.
std::int64_t NextNumber(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& direction, int period);

// Хотя бы одна из услуг уже включена в другой счёт.
bool AnyChargeInOtherInvoice(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::vector<boost::uuids::uuid>& service_charge_ids,
    const boost::uuids::uuid& invoice_id);

// Услуги, которые можно включить в счёт: страница на limit + 1 строку.
std::vector<models::ServiceCharge> ListChargeCandidates(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListInvoiceCandidatesRequest& request);

// Состав счёта.
void ReplaceCharges(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const domain::Invoice& invoice);
void AddCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const models::pg::ServiceChargeRaw& charge);
void UpdateCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const models::pg::ServiceChargeRaw& charge);
void RemoveCharge(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& invoice_id, const boost::uuids::uuid& service_charge_id);
}  // namespace finance::storage::invoices
