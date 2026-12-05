#include <algorithm>
#include <components/container_plan.hpp>
#include <converters/shipments.hpp>
#include <converters/transportations.hpp>
#include <domain/audit.hpp>
#include <domain/container_plan.hpp>
#include <domain/revision.hpp>
#include <domain/shipment_card.hpp>
#include <logistics/sql_queries.hpp>
#include <models/pg/container_fact.hpp>
#include <models/pg/shipment_item.hpp>
#include <models/pg/shipment_raw.hpp>
#include <models/shipment_plan_lock.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <stdexcept>
#include <storage/idempotency.hpp>
#include <storage/transportations.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;

namespace {
// Повтор команды отдаёт и позицию, и созданные перевозки.
constexpr storage::idempotency::Replay<models::ContainerPlanCreateTransportationsResult>
    kCreateTransportationsReplay{audit::kCreateTransportations.Name};

std::optional<models::pg::ShipmentItem> LockItem(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& item_id) {
    const auto rows = transaction.Execute(sql::kLockItem, organization, item_id);
    if (rows.IsEmpty())
        return std::nullopt;
    return rows.AsSingleRow<models::pg::ShipmentItem>();
}

// Позиция после записи в этой же транзакции.
models::ShipmentItem ReadWrittenItem(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const pg::ResultSet& written) {
    const auto item =
        LockItem(transaction, organization, written.AsSingleRow<boost::uuids::uuid>());
    if (!item.has_value())
        throw std::logic_error{"Записанная позиция не найдена"};
    return converters::Convert(item.value());
}
}  // namespace

ContainerPlanComponent::ContainerPlanComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()),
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

    const auto result = ReadWrittenItem(transaction, organization,
        transaction.Execute(sql::kAddItem, organization, request.shipment_id,
            request.container_type_code, models::EnumValue(request.container_ownership),
            request.planned_quantity));
    transaction.Execute(sql::kBumpPlanRevision, organization, request.shipment_id);
    storage::idempotency::SaveReplay(transaction, organization, audit::kAddItem, request, result);

    // Позиция попадает и в историю своей поставки.
    platform::audit::Record(transaction, organization, actor, audit::kAddItem, result.id,
        result.revision, request, result, {result.shipment_id});
    transaction.Commit();
    return result;
}

models::ContainerPlanListResult ContainerPlanComponent::ListPlan(
    const boost::uuids::uuid& organization, const models::ListItemsRequest& request) const {
    const auto& shipment_id = request.shipment_id;
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto plan = transaction.Execute(sql::kGetPlanRevision, organization, shipment_id);
    if (plan.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Поставка не найдена"};
    const auto plan_revision = plan.AsSingleRow<std::int64_t>();
    auto rows = transaction.Execute(sql::kListItems, organization, shipment_id)
                    .AsContainer<std::vector<models::pg::ShipmentItem>>();
    auto facts = transaction.Execute(sql::kContainerFacts, organization, shipment_id)
                     .AsContainer<std::vector<models::pg::ContainerFact>>();
    transaction.Commit();
    const ContainerPlanSnapshot snapshot{
        .Items = std::move(rows), .Facts = std::move(facts), .PlanRevision = plan_revision};
    return domain::container_plan::BuildPlanPage(snapshot, request.after, request.limit);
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
    const auto current = LockItem(transaction, organization, request.item_id);
    if (!current.has_value())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    domain::CheckRevision(current.value().Revision, request.expected_revision);

    const auto result = ReadWrittenItem(transaction, organization,
        transaction.Execute(
            sql::kUpdateItem, organization, request.item_id, request.planned_quantity));
    transaction.Execute(sql::kBumpPlanRevision, organization, shipment_id);

    platform::audit::Record(transaction, organization, actor, audit::kUpdateItem, result.id,
        result.revision, request, result, {result.shipment_id});
    transaction.Commit();
    return result;
}

models::ContainerPlanCreateTransportationsResult ContainerPlanComponent::CreateTransportations(
    const models::CreateTransportationsRequest& request,
    const platform::auth::Identity& actor) const {
    const auto organization = platform::auth::GetOrganization(actor);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto replay = storage::idempotency::ClaimReplay(
        transaction, organization, kCreateTransportationsReplay, request);
    if (replay.has_value()) {
        transaction.Commit();
        return replay.value();
    }

    // Порядок блокировок как у правки позиции: поставка, затем позиция.
    const auto owner = transaction.Execute(sql::kItemShipment, organization, request.item_id);
    if (owner.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    const auto shipment_id = owner.AsSingleRow<boost::uuids::uuid>();
    transaction.Execute(sql::kLockShipmentPlan, organization, shipment_id);
    const auto locked = LockItem(transaction, organization, request.item_id);
    if (!locked.has_value())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    const auto& item = locked.value();
    domain::CheckRevision(item.Revision, request.expected_revision);

    const auto created =
        transaction
            .Execute(sql::kCreateTransportations, organization, shipment_id, item.Id,
                static_cast<std::int64_t>(request.quantity), item.ContainerType, item.Ownership)
            .AsContainer<std::vector<boost::uuids::uuid>>();
    const auto updated = ReadWrittenItem(transaction, organization,
        transaction.Execute(sql::kBumpItemRevision, organization, item.Id));

    models::ContainerPlanCreateTransportationsResult result{
        .item = updated, .transportation_ids = created};
    for (const auto& transportation :
        storage::transportations::Load(transaction, organization, created))
        platform::audit::Record(transaction, organization, actor, audit::kCreateTransportation,
            request, transportation);
    storage::idempotency::SaveReplay(
        transaction, organization, kCreateTransportationsReplay, request, result);

    // Создание перевозок попадает в историю позиции и её поставки.
    platform::audit::Record(transaction, organization, actor, audit::kCreateTransportations,
        request, updated, {updated.shipment_id});
    transaction.Commit();
    return result;
}
}  // namespace logistics
