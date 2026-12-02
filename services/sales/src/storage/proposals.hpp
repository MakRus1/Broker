#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL коммерческого предложения.
namespace sales::storage::proposals {
namespace pg = userver::storages::postgres;

// Предложение; если его нет — 404 proposal_not_found.
models::Proposal Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
models::Proposal Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Редакция предложения из журнала change_log; если её нет — 404 proposal_not_found.
models::Proposal FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision);

// Предложения входящего запроса.
std::vector<models::Proposal> List(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id);
// Число вариантов предложения во входящем запросе.
std::int64_t Count(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id);

// Создаёт предложение (expected == 0) или заменяет текущую редакцию expected следующей;
// false — предложение уже есть или текущая редакция не expected.
bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Proposal& proposal, std::int64_t expected);

}  // namespace sales::storage::proposals
