#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <vector>

// Чтение истории редакций Sales: записи после request.after_revision.
namespace sales::storage::history {
namespace pg = userver::storages::postgres;

std::vector<models::SalesHistoryEntry> Cards(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);
std::vector<models::SalesContactHistoryEntry> Contacts(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);
std::vector<models::InquiryHistoryEntry> Inquiries(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);
std::vector<models::ProposalHistoryEntry> Proposals(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);
std::vector<models::RfqHistoryEntry> Rfqs(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);

}  // namespace sales::storage::history
