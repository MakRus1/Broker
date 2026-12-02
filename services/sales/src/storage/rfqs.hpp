#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <map>
#include <openapi/models.hpp>
#include <optional>
#include <platform/audit/audit.hpp>
#include <set>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL запроса ставок.
namespace sales::storage::rfqs {
namespace pg = userver::storages::postgres;

// Текущая редакция запроса ставок; если его нет — 404 rfq_not_found.
models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Редакции запросов ставок по парам (id, редакция) одним запросом из журнала change_log;
// если какой-то нет — 404 rfq_not_found.
using RevisionKey = platform::audit::RevisionKey;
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

// Создаёт запрос ставок (expected == 0) или заменяет текущую редакцию expected следующей;
// false — запрос уже есть или текущая редакция другая.
bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Rfq& rfq, std::int64_t expected);

}  // namespace sales::storage::rfqs
