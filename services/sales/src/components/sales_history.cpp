#include <audit/actions.hpp>
#include <components/sales_history.hpp>
#include <converters/history.hpp>
#include <platform/audit/changes.hpp>
#include <platform/db.hpp>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace {
namespace pg = userver::storages::postgres;

// События истории из журнала, новые первыми: изменённые поля относительно соседней
// предыдущей редакции.
template <typename Event, typename Model, std::size_t N, std::size_t F>
std::vector<Event> Read(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const platform::audit::History<Model, N>& history,
    const std::array<platform::audit::HistoryField, F>& fields,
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
        event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
            platform::audit::Changes(fields, row));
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
    return Read<models::SalesCardEvent>(
        cluster_, organization, audit::kCardHistory, converters::history::kCardFields, request);
}

std::vector<models::SalesContactEvent> SalesHistoryComponent::GetContactHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::SalesContactEvent>(cluster_, organization, audit::kContactHistory,
        converters::history::kContactFields, request);
}

std::vector<models::InquiryEvent> SalesHistoryComponent::GetInquiryHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::InquiryEvent>(cluster_, organization, audit::kInquiryHistory,
        converters::history::kInquiryFields, request);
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
