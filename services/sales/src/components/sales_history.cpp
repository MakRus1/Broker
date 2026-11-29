#include <components/sales_history.hpp>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
SalesHistoryComponent::SalesHistoryComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

std::vector<models::SalesHistoryEntry> SalesHistoryComponent::GetCardHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return storage::history::Cards(cluster_, organization, request);
}

std::vector<models::SalesContactHistoryEntry> SalesHistoryComponent::GetContactHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return storage::history::Contacts(cluster_, organization, request);
}

std::vector<models::InquiryHistoryEntry> SalesHistoryComponent::GetInquiryHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return storage::history::Inquiries(cluster_, organization, request);
}

std::vector<models::ProposalHistoryEntry> SalesHistoryComponent::GetProposalHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return storage::history::Proposals(cluster_, organization, request);
}

std::vector<models::RfqHistoryEntry> SalesHistoryComponent::GetRfqHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return storage::history::Rfqs(cluster_, organization, request);
}

}  // namespace sales
