#include <platform/handler_error.hpp>
#include <sales/sql_queries.hpp>
#include <storage/cards.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/date.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
using platform::ApiError;

std::optional<models::SalesCard> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<json::Value>();
    if (!row.has_value())
        return std::nullopt;
    return models::ParseModelJson(*row, std::type_identity<models::SalesCard>{});
}

models::SalesCard Require(const pg::ResultSet& rows) {
    auto card = Read(rows);
    if (!card.has_value())
        throw platform::ApiError<404>{"not_found", "Карточка клиента не найдена в организации"};
    return std::move(*card);
}
}  // namespace

namespace sales::storage::cards {
std::optional<boost::uuids::uuid> LockStage(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kLockCards, organization, id)
        .AsOptionalSingleRow<boost::uuids::uuid>();
}

models::SalesCard Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(transaction.Execute(sql::kGetCards, organization, id));
}

models::SalesCard Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetCards, organization, id));
}

bool Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request) {
    return !transaction
                .Execute(
                    sql::kCreateCards, organization, json::ValueBuilder(request).ExtractValue())
                .IsEmpty();
}

bool Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request) {
    return !transaction
                .Execute(sql::kUpdateCards, organization,
                    json::ValueBuilder(request).ExtractValue(), request.expected_revision)
                .IsEmpty();
}

void ClearChangedActionSource(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request) {
    transaction.Execute(
        sql::kClearChangedActionSource, organization, json::ValueBuilder(request).ExtractValue());
}

void SetNextActionFromContact(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& card_id, const std::string& next_action,
    userver::utils::datetime::Date next_action_date, const boost::uuids::uuid& contact_id) {
    transaction.Execute(sql::kUpdateContactNextAction, organization, card_id, next_action,
        next_action_date, contact_id);
}

std::optional<models::SalesCard> CorrectNextAction(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::UpdateSalesContactRequest& request) {
    return Read(transaction.Execute(sql::kCorrectContactNextAction, organization, request.id,
        json::ValueBuilder(request).ExtractValue()));
}

}  // namespace sales::storage::cards
