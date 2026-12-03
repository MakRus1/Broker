#include <audit/actions.hpp>
#include <boost/uuid/random_generator.hpp>
#include <clients/transportations/client.hpp>
#include <components/transportation_operations.hpp>
#include <converters/shipments.hpp>
#include <domain/shipment_card.hpp>
#include <models/pg/creation_operation.hpp>
#include <models/pg/shipment_item.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <platform/outbox/component.hpp>
#include <shipments/sql_queries.hpp>
#include <storage/idempotency.hpp>
#include <storage/outbox.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace shipments {
namespace pg = userver::storages::postgres;

TransportationOperationsComponent::TransportationOperationsComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-shipments").GetCluster()) {
}

models::CreationOperation TransportationOperationsComponent::GetCreationOperation(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& operation_id) const {
    const auto rows = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kGetOperation, organization, operation_id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Операция не найдена"};
    return converters::Convert(rows.AsSingleRow<models::pg::CreationOperation>());
}

models::CreationOperation TransportationOperationsComponent::RequestTransportations(
    const platform::auth::Identity& identity, const models::CreateOperationRequest& request) const {

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto organization = platform::auth::GetOrganization(identity);
    const auto replay = storage::idempotency::ClaimReplay(
        transaction, organization, audit::kCreateOperation, request);
    if (replay.has_value()) {
        transaction.Commit();
        return replay.value();
    }

    // Блокировка защищает снимок позиции при создании операции.
    const auto rows = transaction.Execute(sql::kLockItem, organization, request.item_id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Позиция не найдена"};
    const auto item = rows.AsSingleRow<models::pg::ShipmentItem>();
    domain::CheckRevision(item.Revision, request.expected_revision);

    models::CreationOperation result;
    result.id = boost::uuids::random_generator{}();
    result.item_id = item.Id;
    result.quantity = request.quantity;
    result.status = models::OperationStatus::Pending;

    namespace api = clients::transportations::ApiInternalV1TransportationsEnsureCreated;
    api::RequestBody payload;
    payload.operation_id = result.id;
    payload.organization_id = organization;
    payload.shipment_id = item.ShipmentId;
    payload.item_id = item.Id;
    payload.quantity = request.quantity;
    payload.schema_version =
        clients::transportations::models::EnsureCreatedRequest_schema_version::Value1;
    payload.container_type_code = item.ContainerType;
    payload.container_ownership = clients::transportations::models::ParseEnumScalar(
        item.Ownership, clients::transportations::models::ContainerOwnership{});

    // Payload сохраняется один раз и не пересобирается из изменяемой позиции при повторах.
    const auto document = userver::formats::json::FromString(api::ToJson(payload));
    transaction.Execute(sql::kCreateOperation, organization, result.id, item.Id, request.quantity);
    platform::outbox::Enqueue(
        transaction, storage::outbox::kCreateTransportations, payload.operation_id, document);
    storage::idempotency::SaveReplay(
        transaction, organization, audit::kCreateOperation, request, result);

    platform::audit::Record(transaction, organization, identity, audit::kCreateOperation, result.id,
        std::nullopt, request, result);
    transaction.Commit();
    return result;
}

}  // namespace shipments
