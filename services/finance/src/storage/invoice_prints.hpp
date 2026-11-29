#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <optional>
#include <userver/storages/postgres/transaction.hpp>

// Сохранённые печатные формы счёта: одна на редакцию.
namespace finance::storage::invoice_prints {
namespace pg = userver::storages::postgres;

std::optional<models::InvoicePrintData> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& invoice_id,
    std::int64_t revision);
// Блокирует счёт и возвращает его текущую редакцию; nullopt, если счёта нет.
std::optional<std::int64_t> LockRevision(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& invoice_id);
// Сохраняет форму редакции. Если её уже сохранил параллельный запрос, возвращает сохранённую.
models::InvoicePrintData Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::InvoicePrintData& data);
}  // namespace finance::storage::invoice_prints
