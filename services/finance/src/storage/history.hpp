#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <platform/auth/identity.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/transaction.hpp>

// Журналы редакций финансовых документов. У каждой сущности своя таблица истории,
// но запись одинаковая: редакция, автор и снимок с его именем.
namespace finance::storage::history {
enum class Entity { FinancialLabel, ServiceCharge, Invoice, Payment };

void Write(userver::storages::postgres::Transaction& transaction, Entity entity,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id, std::int64_t revision,
    const platform::auth::Identity& author, const userver::formats::json::Value& snapshot);

// Снимок редакции — сериализованное значение с именем автора.
inline void Write(userver::storages::postgres::Transaction& transaction, Entity entity,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id, std::int64_t revision,
    const platform::auth::Identity& author, const auto& value) {
    userver::formats::json::ValueBuilder snapshot(value);
    snapshot["actor_name"] = author.DisplayName;
    Write(transaction, entity, organization, id, revision, author, snapshot.ExtractValue());
}
}  // namespace finance::storage::history
