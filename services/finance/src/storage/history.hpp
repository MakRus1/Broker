#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <platform/auth/identity.hpp>
#include <userver/formats/json/value.hpp>
#include <userver/storages/postgres/transaction.hpp>

// Журналы редакций финансовых документов. У каждой сущности своя таблица истории,
// но запись одинаковая: редакция, автор и снимок с его именем.
namespace finance::storage::history {
enum class Entity { FinancialLabel, ServiceCharge, Invoice, Payment };

// Пишет редакцию в журнал сущности. В снимок добавляется имя автора (actor_name).
void Write(userver::storages::postgres::Transaction& transaction, Entity entity,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id, std::int64_t revision,
    const platform::auth::Identity& author, const userver::formats::json::Value& snapshot);
}  // namespace finance::storage::history
