#include <components/transportations.hpp>
#include <configs/keys.hpp>
#include <converters/transportations.hpp>
#include <domain/audit.hpp>
#include <domain/revision.hpp>
#include <models/errors.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/text.hpp>
#include <registry/transportations.hpp>
#include <storage/idempotency.hpp>
#include <storage/transportations.hpp>
#include <userver/components/component_context.hpp>
#include <userver/dynamic_config/storage/component.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/formats/parse/boost_uuid.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/storages/postgres/io/json_types.hpp>

namespace {
namespace models = logistics::models;
namespace json = userver::formats::json;

// Перевозки поставки на одном текущем участке; без участка — фактов нет или путь завершён.
struct ProgressRow {
    std::optional<boost::uuids::uuid> SegmentId;
    std::int64_t Quantity{};
};

// Участок из снимка истории. Снимки до переноса маршрута в таблицы несут поля,
// которых больше нет в участке перевозки.
models::RouteSegment HistorySegment(const json::Value& document) {
    json::ValueBuilder segment(document);
    for (const auto* legacy :
        {"inherited", "origin", "destination", "planned_departure_at", "planned_arrival_at"})
        segment.Remove(legacy);
    return models::ParseModelJson(
        segment.ExtractValue(), std::type_identity<models::RouteSegment>{});
}

void ValidateDetails(models::TransportationType type,
    const std::optional<std::string>& container_type,
    const std::optional<models::ContainerOwnership>& ownership,
    const std::optional<std::string>& container_number, bool has_iso_code) {
    if (type != models::TransportationType::Container &&
        (container_type.has_value() || ownership.has_value() || container_number.has_value() ||
            has_iso_code))
        throw platform::ApiError<400>{
            "unexpected_container", "Контейнерные поля доступны только для контейнерной перевозки"};
}

void ValidateContainerCatalog(const platform::configs::Json& catalog,
    const std::optional<std::string>& group_code, const std::optional<std::string>& iso_code,
    bool group_changed) {
    const bool known = group_code.has_value() && catalog.HasMember(group_code.value());
    if (group_changed && group_code.has_value() &&
        (!known || !catalog[group_code.value()]["active"].As<bool>()))
        throw platform::ApiError<400>{"invalid_container_type", "Выберите активный тип контейнера"};
    if (!iso_code.has_value())
        return;
    if (known) {
        for (const auto& allowed : catalog[group_code.value()]["iso_codes"])
            if (allowed.As<std::string>() == iso_code.value())
                return;
    }
    throw platform::ApiError<400>{
        "invalid_container_iso_code", "Код ISO не соответствует выбранному типу контейнера"};
}

}  // namespace

namespace logistics {
namespace pg = userver::storages::postgres;

models::RegistryFilterValues TransportationsComponent::FilterValues(
    const boost::uuids::uuid& organization, const models::FilterValuesRequest& request) {
    return transportation_registry::FilterValues(cluster_, station_reads_, organization, request);
}

TransportationsComponent::TransportationsComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()),
      configs_(context.FindComponent<userver::components::DynamicConfig>().GetSource()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      transport_locations_(
          context.FindComponent<clients::transport_locations::Component>().GetClient()) {}

models::Transportation TransportationsComponent::FindTransportation(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    auto result = storage::transportations::Load(transaction, organization, id);
    transaction.Commit();
    return result;
}

models::Transportation TransportationsComponent::LoadCurrent(const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t expected_revision) const {
    auto current = FindTransportation(organization, id);
    domain::CheckRevision(current.revision, expected_revision);
    return current;
}

models::TransportationHistoryResult TransportationsComponent::GetTransportationHistory(
    const boost::uuids::uuid& organization, const models::ListHistoryRequest& request) const {
    // Наличие перевозки и её история проверяются в одном снимке.
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    storage::transportations::Load(transaction, organization, request.transportation_id);
    // Кроме изменённых полей событие несёт причину и участок из запроса и маршрут после
    // изменения.
    auto events = audit::kTransportationHistory.Read<models::TransportationEvent>(transaction,
        organization, request.transportation_id, request.before, request.limit,
        [](const platform::audit::Entry& entry, models::TransportationEvent& event, auto&) {
            const auto& body = entry.Request;
            if (body.HasMember("reason"))
                event.reason = body["reason"].As<std::string>();
            if (body.HasMember("route_segment_id"))
                event.route_segment_id = body["route_segment_id"].As<boost::uuids::uuid>();
            if (body.HasMember("event_kind"))
                event.event_kind = models::ParseEnumScalar(
                    body["event_kind"].As<std::string>(), models::EventKind{});
            for (const auto& route_segment : entry.After["route_segments"])
                event.route_segments.push_back(HistorySegment(route_segment));
        });
    transaction.Commit();
    return models::TransportationHistoryResult{.items = std::move(events)};
}

models::Transportation TransportationsComponent::CreateTransportation(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::CreateTransportationRequest& request) const {
    // Повтор отдаёт перевозку в текущем виде: маршрут поставки мог измениться.
    if (const auto saved = storage::idempotency::FindSavedReplay(
            cluster_, organization, audit::kCreateTransportation, request);
        saved.has_value())
        return FindTransportation(organization, saved.value().id);

    ValidateDetails(request.type, request.container_type_code, request.container_ownership,
        request.container_number, request.container_iso_code.has_value());
    if (request.container_type_code.has_value() || request.container_iso_code.has_value())
        ValidateContainerCatalog(configs_.GetSnapshot().Get(configs::CONTAINER_CATALOG),
            request.container_type_code, request.container_iso_code, true);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // ID перевозки занимается одной вставкой ключа; повтор ждёт фиксации первой транзакции
    // и читает её результат. Результат записывается ниже в этой же транзакции.
    if (const auto saved = storage::idempotency::ClaimReplay(
            transaction, organization, audit::kCreateTransportation, request);
        saved.has_value()) {
        auto result = storage::transportations::Load(transaction, organization, saved.value().id);
        transaction.Commit();
        return result;
    }
    try {
        transaction.Execute(sql::kCreateManualTransportation, organization, request.id,
            request.shipment_id, models::EnumValue(request.type), request.hazardous,
            request.container_type_code, converters::ConvertOwnership(request.container_ownership),
            platform::TrimToOptional(request.container_number), request.container_iso_code);
    } catch (const pg::ForeignKeyViolation&) {
        throw platform::ApiError<404>{"shipment_not_found", "Поставка не найдена"};
    }
    auto result = storage::transportations::Load(transaction, organization, request.id);
    storage::idempotency::SaveReplay(
        transaction, organization, audit::kCreateTransportation, request, result);
    platform::audit::Record(
        transaction, organization, identity, audit::kCreateTransportation, request, result);
    transaction.Commit();
    return result;
}

models::Transportation TransportationsComponent::UpdateTransportation(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::UpdateTransportationRequest& request) const {
    const auto current =
        LoadCurrent(organization, request.transportation_id, request.expected_revision);
    const auto requested_iso = request.container_iso_code.value_or(std::nullopt);
    ValidateDetails(request.type, request.container_type_code, request.container_ownership,
        request.container_number, requested_iso.has_value());

    const bool group_changed = current.container_type_code != request.container_type_code;
    const auto iso_code = request.container_iso_code.has_value() || group_changed ||
            request.type != models::TransportationType::Container
        ? requested_iso
        : current.container_iso_code;
    if (group_changed || iso_code != current.container_iso_code)
        ValidateContainerCatalog(configs_.GetSnapshot().Get(configs::CONTAINER_CATALOG),
            request.container_type_code, iso_code, group_changed);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto updated = transaction.Execute(sql::kUpdateTransportation, organization,
        request.transportation_id, models::EnumValue(request.type), request.hazardous,
        request.container_type_code, converters::ConvertOwnership(request.container_ownership),
        platform::TrimToOptional(request.container_number), iso_code, request.expected_revision);
    if (updated.IsEmpty())
        throw RevisionConflict{};
    auto result =
        storage::transportations::Load(transaction, organization, request.transportation_id);
    platform::audit::Record(
        transaction, organization, identity, audit::kUpdateTransportation, request, result);
    transaction.Commit();
    return result;
}

models::ShipmentRouteProgress TransportationsComponent::GetShipmentRouteProgress(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const {
    const auto rows = cluster_
                          ->Execute(pg::ClusterHostType::kMaster, sql::kShipmentRouteProgress,
                              organization, shipment_id)
                          .AsContainer<std::vector<ProgressRow>>(pg::kRowTag);
    models::ShipmentRouteProgress result{};
    for (const auto& row : rows) {
        result.total += row.Quantity;
        if (row.SegmentId.has_value())
            result.current.push_back(
                {.quantity = row.Quantity, .route_segment_id = row.SegmentId.value()});
    }
    return result;
}

}  // namespace logistics
