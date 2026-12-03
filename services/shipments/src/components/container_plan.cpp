#include <algorithm>
#include <audit/actions.hpp>
#include <components/container_plan.hpp>
#include <converters/shipments.hpp>
#include <domain/shipment_card.hpp>
#include <models/pg/pending_container_creation.hpp>
#include <models/pg/shipment_item.hpp>
#include <models/shipment_plan_lock.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <shipments/sql_queries.hpp>
#include <storage/idempotency.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace shipments {
namespace pg = userver::storages::postgres;

ContainerPlanComponent::ContainerPlanComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-shipments").GetCluster()),
      settings_(context.FindComponent<SettingsComponent>()) {}

models::ShipmentItem ContainerPlanComponent::AddPlannedContainer(
    const models::AddItemRequest& request, const platform::auth::Identity& actor) const {
    const auto organization = platform::auth::GetOrganization(actor);
    const auto rules = settings_.LoadRules(organization);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto replay =
        storage::idempotency::ClaimReplay(transaction, organization, audit::kAddItem, request);
    if (replay.has_value()) {
        transaction.Commit();
        return replay.value();
    }

    const auto shipment =
        transaction.Execute(sql::kLockShipmentPlan, organization, request.shipment_id);
    if (shipment.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Поставка не найдена"};

    // Редакция плана отсекает параллельное добавление тех же строк: иначе количества
    // молча сложатся. Поля самой поставки и её редакцию добавление не трогает.
    const auto previous = shipment.AsSingleRow<models::ShipmentPlanLock>(pg::kRowTag);
    domain::CheckRevision(previous.PlanRevision, request.expected_plan_revision);

    const auto settings = settings_.Resolve(organization, previous.CustomerId, rules);
    if (!settings.PlannedContainers)
        throw platform::ApiError<400>{
            "planned_containers_disabled", "Плановые контейнеры отключены для организации"};
    const auto types = settings_.GetContainerTypes();
    if (std::ranges::find(types, request.container_type_code) == types.end())
        throw platform::ApiError<400>{
            "invalid_container_type", "Тип контейнера недоступен в справочнике"};

    const auto row =
        transaction
            .Execute(sql::kAddItem, organization, request.shipment_id, request.container_type_code,
                models::EnumValue(request.container_ownership), request.planned_quantity)
            .AsSingleRow<models::pg::ShipmentItem>();
    transaction.Execute(sql::kBumpPlanRevision, organization, request.shipment_id);
    const auto result = converters::Convert(row);
    storage::idempotency::SaveReplay(transaction, organization, audit::kAddItem, request, result);

    // Позиция попадает и в историю своей поставки.
    platform::audit::Record(transaction, organization, actor, audit::kAddItem, result.id,
        result.revision, request, result, {result.shipment_id});
    transaction.Commit();
    return result;
}

ContainerPlanSnapshot ContainerPlanComponent::LoadPlan(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto plan = transaction.Execute(sql::kGetPlanRevision, organization, shipment_id);
    if (plan.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Поставка не найдена"};
    const auto plan_revision = plan.AsSingleRow<std::int64_t>();
    auto rows = transaction.Execute(sql::kListItems, organization, shipment_id)
                    .AsContainer<std::vector<models::pg::ShipmentItem>>();
    auto pending = transaction.Execute(sql::kPendingContainerCreations, organization, shipment_id)
                       .AsContainer<std::vector<models::pg::PendingContainerCreation>>();
    transaction.Commit();
    return {.Items = std::move(rows), .Pending = std::move(pending), .PlanRevision = plan_revision};
}

models::ShipmentItem ContainerPlanComponent::UpdatePlannedContainer(
    const models::UpdateItemRequest& request, const platform::auth::Identity& actor) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto organization = platform::auth::GetOrganization(actor);
    // План поставки блокируется раньше позиции, как при добавлении: иначе встречные
    // добавление и правка одной строки ждали бы друг друга.
    const auto owner = transaction.Execute(sql::kItemShipment, organization, request.item_id);
    if (owner.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    const auto shipment_id = owner.AsSingleRow<boost::uuids::uuid>();
    transaction.Execute(sql::kLockShipmentPlan, organization, shipment_id);
    const auto rows = transaction.Execute(sql::kLockItem, organization, request.item_id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    domain::CheckRevision(
        rows.AsSingleRow<models::pg::ShipmentItem>().Revision, request.expected_revision);

    const auto row =
        transaction
            .Execute(sql::kUpdateItem, organization, request.item_id, request.planned_quantity)
            .AsSingleRow<models::pg::ShipmentItem>();
    const auto result = converters::Convert(row);
    transaction.Execute(sql::kBumpPlanRevision, organization, shipment_id);

    platform::audit::Record(transaction, organization, actor, audit::kUpdateItem, result.id,
        result.revision, request, result, {result.shipment_id});
    transaction.Commit();
    return result;
}
}  // namespace shipments
