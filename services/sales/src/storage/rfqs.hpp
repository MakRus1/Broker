#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <map>
#include <openapi/models.hpp>
#include <optional>
#include <set>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <utility>
#include <vector>

// SQL запроса ставок.
namespace sales::storage::rfqs {
namespace pg = userver::storages::postgres;

// Текущая редакция запроса ставок; если его нет — 404 rfq_not_found.
models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Сохранённые редакции запросов ставок по парам (id, редакция) одним запросом;
// если какой-то нет — 404 rfq_not_found.
using RevisionKey = std::pair<boost::uuids::uuid, std::int64_t>;
std::map<RevisionKey, models::Rfq> FindRevisions(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const std::set<RevisionKey>& keys);

// Текущая редакция запроса ставок; nullopt — запроса ещё нет.
std::optional<models::Rfq> FindIfExists(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Запросы ставок входящего запроса.
std::vector<models::Rfq> List(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id);
// Число запросов ставок во входящем запросе.
std::int64_t Count(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id);

// Сохраняет запрос ставок и его редакцию при ожидаемой редакции (0 — новый); false —
// редакция другая.
bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Rfq& rfq, std::int64_t expected);

}  // namespace sales::storage::rfqs
