#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/transaction.hpp>

// SQL входящего запроса. Правил здесь нет, они в domain/inquiry.hpp.
namespace sales::storage::inquiries {
namespace pg = userver::storages::postgres;

// Блокирует входящий запрос; если его нет — 404 not_found.
models::Inquiry Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

}  // namespace sales::storage::inquiries
