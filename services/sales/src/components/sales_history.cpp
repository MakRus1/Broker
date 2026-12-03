#include <components/sales_history.hpp>
#include <domain/audit.hpp>
#include <platform/db.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace {
namespace pg = userver::storages::postgres;

// Страница истории сущности, новые события первыми.
template <typename History>
std::vector<models::HistoryEvent> Read(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const History& history,
    const models::HistoryRequest& request) {
    auto transaction =
        cluster->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    auto events = history.template Read<models::HistoryEvent>(transaction, organization, request);
    transaction.Commit();
    return events;
}
}  // namespace

SalesHistoryComponent::SalesHistoryComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

std::vector<models::HistoryEvent> SalesHistoryComponent::GetCardHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return Read(cluster_, organization, audit::kCardHistory, request);
}

std::vector<models::HistoryEvent> SalesHistoryComponent::GetContactHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return Read(cluster_, organization, audit::kContactHistory, request);
}

std::vector<models::HistoryEvent> SalesHistoryComponent::GetInquiryHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return Read(cluster_, organization, audit::kInquiryHistory, request);
}

std::vector<models::HistoryEvent> SalesHistoryComponent::GetProposalHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return Read(cluster_, organization, audit::kProposalHistory, request);
}

std::vector<models::HistoryEvent> SalesHistoryComponent::GetRfqHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& request) const {
    return Read(cluster_, organization, audit::kRfqHistory, request);
}

}  // namespace sales
