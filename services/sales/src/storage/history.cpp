#include <sales/sql_queries.hpp>
#include <storage/history.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

template <typename Entry>
std::vector<Entry> Read(const pg::ClusterPtr& cluster, const pg::Query& query,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    const auto rows = cluster->Execute(pg::ClusterHostType::kMaster, query, organization,
        request.id, request.after_revision.value_or(0));
    std::vector<Entry> history;
    history.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<json::Value>())
        history.push_back(models::ParseModelJson(row, std::type_identity<Entry>{}));
    return history;
}

template <typename Entity>
void Insert(pg::Transaction& transaction, const pg::Query& query,
    const boost::uuids::uuid& organization, const std::string& actor, const Entity& entity) {
    transaction.Execute(query, organization, entity.id, entity.revision, actor,
        json::ValueBuilder(entity).ExtractValue());
}
}  // namespace

namespace sales::storage::history {
std::vector<models::SalesHistoryEntry> Cards(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    return Read<models::SalesHistoryEntry>(cluster, sql::kHistoryCards, organization, request);
}

std::vector<models::SalesContactHistoryEntry> Contacts(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    return Read<models::SalesContactHistoryEntry>(
        cluster, sql::kHistoryContacts, organization, request);
}

std::vector<models::InquiryHistoryEntry> Inquiries(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    return Read<models::InquiryHistoryEntry>(
        cluster, sql::kHistoryInquiries, organization, request);
}

std::vector<models::ProposalHistoryEntry> Proposals(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    return Read<models::ProposalHistoryEntry>(
        cluster, sql::kHistoryProposals, organization, request);
}

std::vector<models::RfqHistoryEntry> Rfqs(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) {
    return Read<models::RfqHistoryEntry>(cluster, sql::kHistoryRfqs, organization, request);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::SalesCard& card) {
    Insert(transaction, sql::kWriteCardHistory, organization, actor, card);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::SalesContact& contact) {
    Insert(transaction, sql::kWriteContactHistory, organization, actor, contact);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Inquiry& inquiry) {
    Insert(transaction, sql::kWriteInquiryHistory, organization, actor, inquiry);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Proposal& proposal) {
    transaction.Execute(sql::kWriteProposalHistory, organization,
        json::ValueBuilder(proposal).ExtractValue(), actor);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Rfq& rfq) {
    transaction.Execute(
        sql::kWriteRfqHistory, organization, json::ValueBuilder(rfq).ExtractValue(), actor);
}

}  // namespace sales::storage::history
