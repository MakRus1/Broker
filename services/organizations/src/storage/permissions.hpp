#pragma once
#include <models/permission_row.hpp>
#include <organizations/sql_queries.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

namespace organizations::storage {
enum class PermissionScope { Organization, Platform };

inline std::vector<models::PermissionRow> ListPermissions(
    userver::storages::postgres::Transaction& transaction,
    PermissionScope scope = PermissionScope::Organization) {
    return transaction
        .Execute(scope == PermissionScope::Platform ? sql::kListPlatformPermissions
                                                    : sql::kListPermissions)
        .AsContainer<std::vector<models::PermissionRow>>(userver::storages::postgres::kRowTag);
}
}  // namespace organizations::storage
