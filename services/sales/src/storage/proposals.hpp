#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

// SQL коммерческого предложения.
namespace sales::storage::proposals {
namespace pg = userver::storages::postgres;

// Предложение; если его нет — 404 proposal_not_found.
models::Proposal Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
models::Proposal Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

}  // namespace sales::storage::proposals
