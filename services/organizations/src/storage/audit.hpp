#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/audit.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/auth/identity.hpp>
#include <string>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace organizations::storage {
template <typename Snapshot>
void WriteAudit(userver::storages::postgres::Transaction& transaction,
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const audit::Action<Snapshot>& action, const Snapshot& value) {
    transaction.Execute(sql::kWriteAudit, organization, identity.ActorId(),
        std::string{action.Name}, userver::formats::json::ValueBuilder(value).ExtractValue());
}
}  // namespace organizations::storage
