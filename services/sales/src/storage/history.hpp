#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Редакции предложений и запросов ставок: запись снимка и чтение записей после
// request.after_revision. История карточек, контактов и запросов — в change_log (libs/audit).
namespace sales::storage::history {
namespace pg = userver::storages::postgres;

std::vector<models::ProposalHistoryEntry> Proposals(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);
std::vector<models::RfqHistoryEntry> Rfqs(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::HistoryRequest& request);

// Записывает снимок сохранённой редакции; actor — Identity::ActorId() автора.
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Proposal& proposal);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Rfq& rfq);

}  // namespace sales::storage::history
