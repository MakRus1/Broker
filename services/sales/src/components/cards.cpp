#include <audit/actions.hpp>
#include <components/cards.hpp>
#include <domain/card.hpp>
#include <platform/handler_error.hpp>
#include <storage/cards.hpp>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace pg = userver::storages::postgres;

CardsComponent::CardsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

models::SalesCard CardsComponent::SaveCard(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveSalesCardRequest& request) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    storage::settings::Lock(transaction, organization);
    const auto previous_stage = storage::cards::LockStage(transaction, organization, request.id);
    domain::RequireStage(
        storage::settings::Find(transaction, organization), request.stage_id, previous_stage);

    storage::cards::ClearChangedActionSource(transaction, organization, request);
    const auto saved = request.expected_revision == 0
        ? storage::cards::Create(transaction, organization, request)
        : storage::cards::Update(transaction, organization, request);
    if (!saved)
        throw platform::ApiError<409>{
            "revision_conflict", "Запись уже существует, изменена или передана в поставку"};
    const auto result = storage::cards::Find(transaction, organization, request.id);
    platform::audit::Record(transaction, organization, identity,
        request.expected_revision == 0 ? audit::kCreateCard : audit::kUpdateCard, result.id,
        result.revision, request, result);
    transaction.Commit();
    return result;
}

models::SalesCard CardsComponent::FindCard(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {
    return storage::cards::Find(cluster_, organization, id);
}

}  // namespace sales
