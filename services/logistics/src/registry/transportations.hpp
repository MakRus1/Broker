#pragma once
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>

// Чтение реестра перевозок: страница и значения фильтров.
namespace logistics::transportation_registry {
class StationReads;

models::TransportationListResult List(const userver::storages::postgres::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListTransportationsRequest& request);
models::RegistryFilterValues FilterValues(const userver::storages::postgres::ClusterPtr& cluster,
    StationReads& station_reads, const boost::uuids::uuid& organization,
    const models::FilterValuesRequest& request);
}  // namespace logistics::transportation_registry
