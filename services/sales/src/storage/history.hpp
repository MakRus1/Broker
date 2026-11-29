#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// История редакций Sales: запись снимка и чтение записей после request.after_revision.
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

// Записывает снимок сохранённой редакции; actor — Identity::ActorId() автора.
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::SalesCard& card);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::SalesContact& contact);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Inquiry& inquiry);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Proposal& proposal);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Rfq& rfq);

}  // namespace sales::storage::history
