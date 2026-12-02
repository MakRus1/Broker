#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/proposals.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
using sales::ApiError;

models::Proposal Require(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        throw ApiError<404>{"proposal_not_found", "Предложение не найдено"};
    return models::ParseModelJson(*row, std::type_identity<models::Proposal>{});
}
}  // namespace

namespace sales::storage::proposals {
models::Proposal Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(transaction.Execute(sql::kGetProposal, organization, id));
}

models::Proposal Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetProposal, organization, id));
}

models::Proposal FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision) {
    return Require(cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kGetProposalRevision, organization, id, revision));
}

std::vector<models::Proposal> List(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id) {
    const auto rows = cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kListProposals, organization, inquiry_id);
    std::vector<models::Proposal> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<userver::formats::json::Value>())
        result.push_back(models::ParseModelJson(row, std::type_identity<models::Proposal>{}));
    return result;
}

std::int64_t Count(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id) {
    return transaction.Execute(sql::kCountProposals, organization, inquiry_id)
        .AsSingleRow<std::int64_t>();
}

bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Proposal& proposal, std::int64_t expected) {
    const auto document = userver::formats::json::ValueBuilder(proposal).ExtractValue();
    if (transaction
            .Execute(expected == 0 ? sql::kSaveProposal : sql::kUpdateProposal, organization,
                document, expected)
            .IsEmpty())
        return false;
    transaction.Execute(sql::kSaveProposalRevision, organization, document);
    return true;
}

}  // namespace sales::storage::proposals
