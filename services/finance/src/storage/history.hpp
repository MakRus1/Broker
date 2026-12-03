#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/transaction.hpp>

// Справочные запросы истории финансовых документов; сама история — в change_log (libs/audit).
namespace finance::storage::history {
namespace pg = userver::storages::postgres;

// Документ, историю которого читают.
enum class Source { ServiceCharge, Invoice, Payment };

// Документ, историю которого читают, есть в организации.
bool Exists(pg::Transaction& transaction, Source source, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
}  // namespace finance::storage::history
