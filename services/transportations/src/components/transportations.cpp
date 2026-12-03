#include <boost/uuid/uuid_io.hpp>
#include <components/inherited_route.hpp>
#include <components/routes.hpp>
#include <components/transportations.hpp>
#include <configs/keys.hpp>
#include <converters/container_facts.hpp>
#include <converters/json.hpp>
#include <converters/route.hpp>
#include <converters/saved_transportation.hpp>
#include <converters/transportations.hpp>
#include <domain/audit.hpp>
#include <exception>
#include <map>
#include <models/pg/container_fact.hpp>
#include <models/pg/saved_command.hpp>
#include <models/pg/transportation_raw.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <platform/text.hpp>
#include <set>
#include <storage/route_usage.hpp>
#include <userver/components/component_context.hpp>
#include <userver/dynamic_config/storage/component.hpp>
#include <userver/formats/parse/boost_uuid.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/utils/text.hpp>

namespace {
namespace models = transportations::models;
using platform::ApiError;

std::optional<boost::uuids::uuid> CurrentSegmentId(const userver::formats::json::Value& route) {
    // Последний участок с фактом определяет положение перевозки.
    for (auto index = route.GetSize(); index > 0; --index) {
        const auto segment = transportations::converters::Convert(route[index - 1]);
        if (!segment.inherited.value_or(true))
            continue;

        if (segment.actual_arrival_at.has_value())
            return std::nullopt;
        if (segment.actual_departure_at.has_value())
            return segment.id;
    }
    return std::nullopt;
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

namespace transportations {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

TransportationsComponent::TransportationsComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-transportations")
                   .GetCluster()),
      configs_(context.FindComponent<userver::components::DynamicConfig>().GetSource()),
      routes_(context.FindComponent<RoutesComponent>()) {}

models::Transportation TransportationsComponent::FindTransportation(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {

    const auto rows =
        cluster_->Execute(pg::ClusterHostType::kMaster, sql::kGetTransportation, organization, id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Перевозка не найдена"};
    return converters::Convert(rows.AsSingleRow<models::pg::TransportationRaw>());
}

models::TransportationHistoryResult TransportationsComponent::GetTransportationHistory(
    const boost::uuids::uuid& organization, const models::ListHistoryRequest& request) const {
    // Наличие перевозки и её история проверяются в одном снимке.

    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (transaction.Execute(sql::kGetTransportation, organization, request.transportation_id)
            .IsEmpty())
        throw platform::ApiError<404>{"not_found", "Перевозка не найдена"};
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
                event.route_segments.push_back(converters::Convert(route_segment));
        });
    transaction.Commit();
    return models::TransportationHistoryResult{.items = std::move(events)};
}

models::Transportation TransportationsComponent::CreateTransportation(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::CreateTransportationRequest& request, const models::ShipmentContext& source,
    std::string_view access_token) const {
    ValidateDetails(request.type, request.container_type_code, request.container_ownership,
        request.container_number, request.container_iso_code.has_value());

    const auto replay = [&](const pg::ResultSet& saved) {
        const auto command = saved.AsSingleRow<models::pg::SavedCommand>();
        if (command.Payload != converters::Document(request) &&
            converters::Document(models::ParseModelJson(
                command.Payload, std::type_identity<models::CreateTransportationRequest>{})) !=
                converters::Document(request))
            throw platform::ApiError<409>{
                "idempotency_conflict", "Содержимое команды создания изменено"};
        auto result = converters::RestoreTransportation(command.Result);
        route_rules::InheritRoute(result, source);
        return result;
    };
    const auto previous = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kFindCommand, organization, request.id);
    if (!previous.IsEmpty())
        return replay(previous);

    models::Transportation prepared{};
    prepared.id = request.id;
    std::optional<std::int64_t> usage_check_version;
    std::exception_ptr preparation_error;
    try {
        if (request.container_type_code.has_value() || request.container_iso_code.has_value())
            ValidateContainerCatalog(configs_.GetSnapshot().Get(configs::CONTAINER_CATALOG),
                request.container_type_code, request.container_iso_code, true);

        if (request.route_segments.has_value()) {
            models::SetRouteRequest route;
            route.transportation_id = request.id;
            route.route_segments = request.route_segments.value();
            usage_check_version =
                routes_.PrepareRouteWrite(organization, access_token, route, source, prepared);
        } else {
            route_rules::InheritRoute(prepared, source);
        }
    } catch (const platform::http::CancelledError&) {
        throw;
    } catch (const platform::http::HandlerErrorBase&) {
        // Пока шла подготовка, другой запрос мог сохранить команду с тем же ключом.
        preparation_error = std::current_exception();
    } catch (const platform::http::ApiError&) {
        // Сбой соседа откладывается так же: сохранённая команда важнее ошибки повтора.
        preparation_error = std::current_exception();
    } catch (const platform::http::TransportError&) {
        preparation_error = std::current_exception();
    } catch (const platform::http::ContractError&) {
        preparation_error = std::current_exception();
    }

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Ключ команды занимается одной вставкой; повтор ждёт фиксации первой транзакции
    // и читает её результат. Результат записывается ниже в этой же транзакции.
    if (transaction
            .Execute(sql::kClaimCommand, organization, request.id, converters::Document(request),
                std::optional<userver::formats::json::Value>{})
            .IsEmpty()) {
        auto result = replay(transaction.Execute(sql::kFindCommand, organization, request.id));
        transaction.Commit();
        return result;
    }
    if (preparation_error)
        std::rethrow_exception(preparation_error);
    storage::CheckRouteWrite(transaction, organization, source.shipment_id, usage_check_version);
    auto result = converters::Convert(
        transaction
            .Execute(sql::kCreateManualTransportation, organization, request.id,
                request.shipment_id, models::EnumValue(request.type), request.hazardous,
                request.container_type_code,
                converters::ConvertOwnership(request.container_ownership),
                platform::TrimToOptional(request.container_number), request.container_iso_code)
            .AsSingleRow<models::pg::TransportationRaw>());
    result.route_segments = std::move(prepared.route_segments);
    result.incoterms = source.incoterms;
    result.loading = source.loading;
    result.carriage_terms = source.carriage_terms;
    if (request.route_segments.has_value())
        transaction.Execute(sql::kSaveRouteSegments, organization, result.id,
            converters::ToStoredRoute(result.route_segments));
    transaction.Execute(
        sql::kCompleteCommand, organization, request.id, converters::Document(result));

    platform::audit::Record(transaction, organization, identity, audit::kCreateTransportation,
        result.id, result.revision, request, result);
    transaction.Commit();
    return result;
}

models::Transportation TransportationsComponent::UpdateTransportation(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    models::UpdateTransportationRequest& request, const models::ShipmentContext& source,
    std::string_view access_token, models::Transportation current) const {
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

    std::optional<std::int64_t> usage_check_version;
    if (request.route_segments.has_value()) {
        models::SetRouteRequest route{.expected_revision = request.expected_revision,
            .route_segments = std::move(request.route_segments.value()),
            .transportation_id = request.transportation_id};
        usage_check_version =
            routes_.PrepareRouteWrite(organization, access_token, route, source, current);
        request.route_segments = std::move(route.route_segments);
    } else {
        route_rules::InheritRoute(current, source);
    }
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    storage::CheckRouteWrite(transaction, organization, source.shipment_id, usage_check_version);
    const auto updated = transaction.Execute(sql::kUpdateTransportation, organization,
        request.transportation_id, models::EnumValue(request.type), request.hazardous,
        request.container_type_code, converters::ConvertOwnership(request.container_ownership),
        platform::TrimToOptional(request.container_number), iso_code, request.expected_revision);
    if (updated.IsEmpty())
        throw RevisionConflict{};
    auto result = converters::Convert(updated.AsSingleRow<models::pg::TransportationRaw>());
    result.route_segments = std::move(current.route_segments);
    result.incoterms = source.incoterms;
    result.loading = source.loading;
    result.carriage_terms = source.carriage_terms;
    if (request.route_segments.has_value())
        transaction.Execute(sql::kSaveRouteSegments, organization, result.id,
            converters::ToStoredRoute(result.route_segments));

    platform::audit::Record(transaction, organization, identity, audit::kUpdateTransportation,
        result.id, result.revision, request, result);
    transaction.Commit();
    return result;
}

models::ShipmentRouteProgress TransportationsComponent::GetShipmentRouteProgress(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const {
    const auto routes = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kShipmentRouteProgress, organization, shipment_id);
    models::ShipmentRouteProgress result{};
    std::map<boost::uuids::uuid, std::int64_t> counts;
    for (const auto& route : routes.AsSetOf<userver::formats::json::Value>()) {
        ++result.total;
        const auto segment_id = CurrentSegmentId(route);
        if (segment_id.has_value())
            ++counts[segment_id.value()];
    }
    for (const auto& [segment_id, quantity] : counts)
        result.current.push_back({.quantity = quantity, .route_segment_id = segment_id});
    return result;
}

models::ContainerFactsResult TransportationsComponent::GetContainerFacts(
    const boost::uuids::uuid& organization, const models::ContainerFactsRequest& request) const {
    const auto rows = cluster_->Execute(pg::ClusterHostType::kMaster, sql::kContainerFacts,
        organization, request.shipment_id, request.pending_operation_ids);
    return converters::Convert(rows.AsContainer<std::vector<models::pg::ContainerFact>>());
}

models::EnsureTransportationsResult TransportationsComponent::CreateTransportationsFromCommand(
    const models::EnsureCreatedRequest& request, const platform::auth::Identity& identity) const {

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto organization = request.organization_id;
    models::CreationOperation result;
    result.id = request.operation_id;
    result.item_id = request.item_id;
    result.quantity = request.quantity;
    result.status = models::OperationStatus::Pending;
    // Ключ операции занимается одной вставкой; повтор ждёт фиксации первой транзакции.
    if (transaction
            .Execute(sql::kClaimCommand, organization, request.operation_id,
                converters::Document(request), converters::Document(result))
            .IsEmpty()) {
        const auto saved =
            transaction.Execute(sql::kFindCommand, organization, request.operation_id)
                .AsSingleRow<models::pg::SavedCommand>();
        if (saved.Payload != converters::Document(request) &&
            converters::Document(models::ParseModelJson(
                saved.Payload, std::type_identity<models::EnsureCreatedRequest>{})) !=
                converters::Document(request))
            throw platform::ApiError<409>{"protocol_conflict", "Содержимое операции изменено"};
        const auto replayed =
            models::ParseModelJson(saved.Result, std::type_identity<models::CreationOperation>{});
        transaction.Commit();
        return models::EnsureTransportationsResult{.operation = replayed};
    }
    result.transportation_ids =
        transaction
            .Execute(sql::kCreateTransportations, organization, request.shipment_id,
                request.item_id, request.operation_id, request.quantity,
                request.container_type_code, models::EnumValue(request.container_ownership))
            .AsContainer<std::vector<boost::uuids::uuid>>();
    result.status = models::OperationStatus::Succeeded;
    transaction.Execute(
        sql::kCompleteCommand, organization, request.operation_id, converters::Document(result));

    platform::audit::Record(transaction, organization, identity, audit::kEnsureCreated, result.id,
        std::nullopt, request, result);
    transaction.Commit();
    return models::EnsureTransportationsResult{.operation = result};
}
}  // namespace transportations
