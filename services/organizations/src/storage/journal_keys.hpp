#pragma once
#include <boost/uuid/uuid.hpp>
#include <organizations/sql_queries.hpp>
#include <string>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

// Ключи сущностей в журнале изменений change_log: у сотрудника и роли свой текстовый
// идентификатор, а журнал ссылается на UUID.
namespace organizations::storage {
// Профиль человека (user_profiles.id) — ключ сотрудника.
inline boost::uuids::uuid GetProfileId(userver::storages::postgres::Transaction& transaction,
    const std::string& issuer, const std::string& subject) {
    return transaction.Execute(sql::kGetProfileId, issuer, subject)
        .AsSingleRow<boost::uuids::uuid>();
}

// uid роли организации.
inline boost::uuids::uuid GetRoleUid(userver::storages::postgres::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::string& role) {
    return transaction.Execute(sql::kGetRoleUid, organization, role)
        .AsSingleRow<boost::uuids::uuid>();
}
}  // namespace organizations::storage
