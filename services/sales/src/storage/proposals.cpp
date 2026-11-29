#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/json_row.hpp>
#include <storage/proposals.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace sales::storage::proposals {
namespace {
models::Proposal Require(const pg::ResultSet& rows) {
    auto proposal = OptionalJsonRow<models::Proposal>(rows);
    if (!proposal.has_value())
        throw ApiError<404>{"proposal_not_found", "Предложение не найдено"};
    return std::move(*proposal);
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
