#include <audit/actions.hpp>
#include <components/sales_history.hpp>
#include <platform/db.hpp>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace {
namespace pg = userver::storages::postgres;

// События истории из журнала: новые первыми; «до» — только соседняя предыдущая редакция.
template <typename Event, typename Model, std::size_t N>
std::vector<Event> Read(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const platform::audit::History<Model, N>& history,
    const models::ChangeHistoryRequest& request) {
    auto transaction =
        cluster->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto entries = platform::audit::List(
        transaction, organization, history, request.id, request.before, request.limit);
    transaction.Commit();
    std::vector<Event> result;
    result.reserve(entries.size());
    for (const auto& row : entries) {
        Event event;
        event.id = row.Id;
        event.action = row.Action;
        event.actor = row.Actor;
        if (!row.ActorName.empty())
            event.actor_name = row.ActorName;
        event.occurred_at = row.OccurredAt.GetUnderlying();
        event.revision = row.Revision.value_or(0);
        event.after = models::ParseModelJson(row.After, std::type_identity<Model>{});
        if (row.Before.has_value()) {
            auto before = models::ParseModelJson(row.Before.value(), std::type_identity<Model>{});
            if (before.revision + 1 == event.revision)
                event.before = std::move(before);
        }
        result.push_back(std::move(event));
    }
    return result;
}
}  // namespace

SalesHistoryComponent::SalesHistoryComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

std::vector<models::SalesCardEvent> SalesHistoryComponent::GetCardHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::SalesCardEvent>(cluster_, organization, audit::kCardHistory, request);
}

std::vector<models::SalesContactEvent> SalesHistoryComponent::GetContactHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::SalesContactEvent>(cluster_, organization, audit::kContactHistory, request);
}

std::vector<models::InquiryEvent> SalesHistoryComponent::GetInquiryHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::InquiryEvent>(cluster_, organization, audit::kInquiryHistory, request);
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
