#include <finance/sql_queries.hpp>
#include <stdexcept>
#include <storage/history.hpp>

namespace finance::storage::history {
namespace {
const auto& Query(Entity entity) {
    switch (entity) {
    case Entity::FinancialLabel:
        return sql::kWriteFinancialLabelHistory;
    case Entity::ServiceCharge:
        return sql::kWriteServiceChargeHistory;
    case Entity::Invoice:
        return sql::kWriteInvoiceHistory;
    case Entity::Payment:
        return sql::kWritePaymentHistory;
    }
    throw std::logic_error("Неизвестный журнал истории");
}
}  // namespace

void Write(userver::storages::postgres::Transaction& transaction, Entity entity,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id, std::int64_t revision,
    const platform::auth::Identity& author, const userver::formats::json::Value& snapshot) {
    transaction.Execute(Query(entity), organization, id, revision, author.ActorId(), snapshot);
}
}  // namespace finance::storage::history
