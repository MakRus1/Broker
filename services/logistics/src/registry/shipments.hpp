#pragma once
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>

// Чтение реестра поставок: страница и значения фильтров.
namespace logistics::shipment_registry {
models::ShipmentsListResult List(const userver::storages::postgres::ClusterPtr& cluster,
    const models::ListShipmentsRequest& request, const boost::uuids::uuid& organization);
models::RegistryFilterValues FilterValues(const userver::storages::postgres::ClusterPtr& cluster,
    const models::ShipmentsFilterValuesRequest& request, const boost::uuids::uuid& organization);
}  // namespace logistics::shipment_registry
