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

}  // namespace sales::storage::history
