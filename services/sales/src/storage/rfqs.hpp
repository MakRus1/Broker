#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <optional>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL запроса ставок.
namespace sales::storage::rfqs {
namespace pg = userver::storages::postgres;

// Текущая редакция запроса ставок; если его нет — 404 rfq_not_found.
models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Сохранённая редакция запроса ставок; если её нет — 404 rfq_not_found.
models::Rfq FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision);

// Текущая редакция запроса ставок; nullopt — запроса ещё нет.
std::optional<models::Rfq> FindIfExists(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Запросы ставок входящего запроса.
std::vector<models::Rfq> List(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id);
// Число запросов ставок во входящем запросе.
std::int64_t Count(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id);

// Сохраняет запрос ставок при ожидаемой редакции (0 — новый); false — редакция другая.
bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Rfq& rfq, std::int64_t expected);

}  // namespace sales::storage::rfqs
