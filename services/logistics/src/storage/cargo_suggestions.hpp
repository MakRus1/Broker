#pragma once
#include <boost/uuid/uuid.hpp>
#include <logistics/sql_queries.hpp>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <vector>

namespace logistics::storage::cargo_suggestions {
namespace pg = userver::storages::postgres;

inline std::vector<std::string> Find(pg::Cluster& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& customer, const std::string& search_query) {
    return cluster
        .Execute(pg::ClusterHostType::kSlave, sql::kListCargoSuggestions, organization, customer,
            search_query)
        .AsContainer<std::vector<std::string>>();
}

inline bool Remove(pg::Cluster& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& customer, const std::string& value) {
    const auto rows = cluster.Execute(
        pg::ClusterHostType::kMaster, sql::kRemoveCargoSuggestion, organization, customer, value);
    return !rows.IsEmpty();
}
}  // namespace logistics::storage::cargo_suggestions
