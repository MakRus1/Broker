#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>

// SQL запроса ставок.
namespace sales::storage::rfqs {
namespace pg = userver::storages::postgres;

// Текущая редакция запроса ставок; если его нет — 404 rfq_not_found.
models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Сохранённая редакция запроса ставок; если её нет — 404 rfq_not_found.
models::Rfq FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision);

}  // namespace sales::storage::rfqs
