#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <vector>

namespace counterparties::storage {
std::vector<models::CounterpartySummary> GetBatch(
    const userver::storages::postgres::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const std::vector<boost::uuids::uuid>& ids);
}  // namespace counterparties::storage
