#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/pg/organization_role_raw.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <string>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

namespace organizations::storage {
namespace pg = userver::storages::postgres;

// Права роли сотрудника в организации; пустой список, если он не сотрудник. Читает
// без блокировки: сценарии, которые меняют состав администраторов, сначала вызывают
// LockOrganization.
inline std::vector<std::string> GetAdministratorPermissions(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity) {
    const auto access = transaction.Execute(
        sql::kGetAdministratorAccess, organization, identity.Issuer, identity.Subject);
    if (access.IsEmpty())
        throw platform::ApiError<404>{"organization_not_found", "Организация не найдена"};
    return access.AsSingleRow<std::vector<std::string>>();
}

// Сериализует изменения, после которых в организации может не остаться администратора.
inline void LockOrganization(pg::Transaction& transaction, const boost::uuids::uuid& organization) {
    if (transaction.Execute(sql::kLockOrganization, organization).IsEmpty())
        throw platform::ApiError<404>{"organization_not_found", "Организация не найдена"};
}

inline models::pg::OrganizationRoleRaw GetRole(
    pg::Transaction& transaction, const boost::uuids::uuid& organization, const std::string& role) {
    const auto rows = transaction.Execute(sql::kGetRole, organization, role);
    if (rows.IsEmpty())
        throw platform::ApiError<400>{"invalid_role", "Выберите существующую роль организации"};
    return rows.AsSingleRow<models::pg::OrganizationRoleRaw>();
}
}  // namespace organizations::storage
