#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/proposals.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace sales::storage::proposals {
namespace {
models::Proposal Require(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        throw ApiError<404>{"proposal_not_found", "Предложение не найдено"};
    return models::ParseModelJson(*row, std::type_identity<models::Proposal>{});
}
}  // namespace

models::Proposal Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(transaction.Execute(sql::kGetProposal, organization, id));
}

models::Proposal Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetProposal, organization, id));
}

}  // namespace sales::storage::proposals
