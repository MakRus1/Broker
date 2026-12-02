#include <audit/actions.hpp>
#include <components/sales_history.hpp>
#include <converters/history.hpp>
#include <iterator>
#include <platform/audit/changes.hpp>
#include <platform/db.hpp>
#include <span>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace {
namespace pg = userver::storages::postgres;

// События истории из журнала, новые первыми: изменённые поля и элементы списков (items)
// относительно соседней предыдущей редакции.
template <typename Event, typename Model, std::size_t N>
std::vector<Event> Read(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const platform::audit::History<Model, N>& history,
    std::span<const platform::audit::HistoryField> fields,
    const models::ChangeHistoryRequest& request,
    std::span<const platform::audit::HistoryItems> items = {}) {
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
        const auto before = platform::audit::ReliableBefore(row);
        auto changes = platform::audit::Diff(fields, before, row.After);
        for (const auto& list : items) {
            auto changed = platform::audit::ItemChanges(list, before, row.After);
            changes.insert(changes.end(), std::make_move_iterator(changed.begin()),
                std::make_move_iterator(changed.end()));
        }
        event.changes = platform::audit::ConvertChanges<models::HistoryChange>(changes);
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

std::vector<models::ProposalEvent> SalesHistoryComponent::GetProposalHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::ProposalEvent>(cluster_, organization, audit::kProposalHistory,
        converters::history::kProposalFields, request, converters::history::kProposalItems);
}

std::vector<models::RfqEvent> SalesHistoryComponent::GetRfqHistory(
    const boost::uuids::uuid& organization, const models::ChangeHistoryRequest& request) const {
    return Read<models::RfqEvent>(cluster_, organization, audit::kRfqHistory,
        converters::history::kRfqFields, request, converters::history::kRfqItems);
}

}  // namespace sales
