#include <algorithm>
#include <audit/actions.hpp>
#include <boost/uuid/string_generator.hpp>
#include <components/shipments.hpp>
#include <components/voyages.hpp>
#include <configs/keys.hpp>
#include <converters/history.hpp>
#include <converters/route_details.hpp>
#include <converters/shipments.hpp>
#include <domain/shipment_card.hpp>
#include <models/errors.hpp>
#include <models/pg/shipment_data.hpp>
#include <models/pg/shipment_dictionary_value.hpp>
#include <models/pg/shipment_raw.hpp>
#include <models/shipment_route_snapshot_row.hpp>
#include <models/shipment_source_record.hpp>
#include <openapi/models.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/document_number.hpp>
#include <platform/http_client.hpp>
#include <set>
#include <shipments/sql_queries.hpp>
#include <storage/idempotency.hpp>
#include <storage/outbox.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/text.hpp>

namespace {
namespace models = shipments::models;
namespace sql = shipments::sql;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
using shipments::ApiError;

bool HasSeaSegment(const models::Shipment& shipment) {
    return std::ranges::any_of(shipment.route_segments,
                               [](const auto& leg) { return leg.sea.has_value(); });
}

std::string GenerateShipmentNumber(pg::Transaction& transaction,
                                   const boost::uuids::uuid& organization,
                                   userver::utils::datetime::Date date, const auto& settings) {
    const auto period = platform::DocumentNumberPeriod(date, settings.ResetNumberYearly);
    const auto sequence = transaction.Execute(sql::kNextShipmentNumber, organization, period)
                              .template AsSingleRow<std::int64_t>();
    const auto result = platform::FormatDocumentNumber(settings.NumberTemplate, date, sequence);
    if (result.size() > 128)
        throw ApiError<400>{"invalid_number_template", "Слишком длинный номер поставки"};
    return result;
}

void RememberCargo(pg::Transaction& transaction, const boost::uuids::uuid& organization,
                   const boost::uuids::uuid& customer,
                   const std::optional<std::string>& description) {
    if (description.has_value())
        transaction.Execute(sql::kRememberCargo, organization, customer, description.value(),
                            userver::utils::text::ToLower(description.value()));
}

models::Shipment InsertShipment(pg::Transaction& transaction,
                                const boost::uuids::uuid& organization,
                                const models::CreateShipmentRequest& body,
                                const configs::ShipmentSettings& settings,
                                const std::vector<std::string>& container_types,
                                const shipments::ShipmentDictionaryValues& dictionaries) {
    auto card = shipments::domain::CreateShipmentCard(body, settings);
    shipments::domain::ValidateCard(card, settings, dictionaries);

    card.Number = body.number.has_value() ? userver::utils::text::Trim(body.number.value())
                                          : GenerateShipmentNumber(transaction, organization,
                                                                   card.ShipmentDate, settings);
    if (card.Number.empty())
        throw ApiError<400>{"invalid_number", "Укажите номер поставки"};

    const auto row = transaction.Execute(sql::kCreateShipment, organization, card)
                         .AsSingleRow<models::pg::ShipmentRaw>();
    if (settings.PlannedContainers && body.planned_containers.has_value()) {
        std::set<std::pair<std::string, models::ContainerOwnership>> positions;
        for (const auto& item : body.planned_containers.value()) {
            if (!positions.emplace(item.container_type_code, item.container_ownership).second)
                throw ApiError<400>{
                    "duplicate_container_position",
                    "Укажите одну позицию для каждого типа контейнера и принадлежности"};
            if (std::ranges::find(container_types, item.container_type_code) ==
                container_types.end())
                throw ApiError<400>{"invalid_container_type",
                                    "Тип контейнера отсутствует в справочнике"};
        }
        transaction.Execute(
            sql::kAddPlannedItems, organization, row.Id,
            userver::formats::json::ValueBuilder(body.planned_containers.value()).ExtractValue());
    }
    RememberCargo(transaction, organization, row.CustomerId, row.CargoDescription);
    return shipments::converters::Convert(row);
}

std::optional<boost::uuids::uuid> ValidateShipmentReplay(const pg::ResultSet& saved,
                                                         const json::Value& document) {
    if (saved.IsEmpty())
        return std::nullopt;
    const auto stored = saved.AsSingleRow<models::ShipmentSourceRecord>(pg::kRowTag);
    const auto normalized = [&] {
        if (stored.Payload.HasMember("shipment"))
            return shipments::converters::Document(models::ParseModelJson(
                stored.Payload, std::type_identity<models::EnsureShipmentRequest>{}));
        return shipments::converters::Document(models::ParseModelJson(
            stored.Payload, std::type_identity<models::CreateShipmentRequest>{}));
    };
    if (stored.Payload != document && normalized() != document)
        throw ApiError<409>{"idempotency_conflict", "Ключ уже использован с другими данными"};
    return stored.ShipmentId;
}

}  // namespace

namespace shipments {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

ShipmentsComponent::ShipmentsComponent(const userver::components::ComponentConfig& config,
                                       const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-shipments").GetCluster()),
      settings_(context.FindComponent<SettingsComponent>()),
      dictionaries_(context.FindComponent<DictionariesCache>()),
      voyages_(context.FindComponent<VoyagesComponent>()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      organizations_(context.FindComponent<clients::organizations::Component>().GetClient()) {}

std::optional<std::string>
ShipmentsComponent::GetCustomerLogist(std::string_view access_token,
                                      const boost::uuids::uuid& customer) const try {
    namespace api = clients::counterparties::ApiV1CounterpartiesGet;
    const auto result = counterparties_.ApiV1CounterpartiesGet(
        api::Request{.body = {.id = customer}}, access_token);

    return result.counterparty.logist.value_or(std::nullopt);
} catch (const platform::http::ErrorByStatus<404>&) {

    throw ApiError<400>{"invalid_customer", "Клиент не найден в организации"};
}

void ShipmentsComponent::ValidateLogist(const boost::uuids::uuid& organization,
                                        std::string_view access_token,
                                        const std::optional<std::string>& subject) const {
    if (!subject)
        return;

    const auto employees = organizations_.ApiOrganizationsEmployeesList(
        {.body = {.limit = 1, .organization_id = organization, .subject = subject}}, access_token);
    if (employees.items.empty())
        throw ApiError<400>{"invalid_logist", "Выберите действующего сотрудника организации"};
}

std::optional<models::Shipment>
ShipmentsComponent::FindCreatedShipment(const boost::uuids::uuid& organization,
                                        const ShipmentSource& source,
                                        const json::Value& document) const {
    const auto saved =
        cluster_->Execute(pg::ClusterHostType::kMaster, sql::kFindSourceShipment, organization,
                          source.Producer, source.Type, source.Id, source.ManualIdempotencyKey);
    const auto shipment_id = ValidateShipmentReplay(saved, document);
    if (!shipment_id.has_value())
        return std::nullopt;
    return converters::Convert(cluster_
                                   ->Execute(pg::ClusterHostType::kMaster, sql::kGetShipment,
                                             organization, shipment_id.value())
                                   .AsSingleRow<models::pg::ShipmentRaw>());
}

// Один сценарий для ручного создания и команд доверенных сервисов.
// Источник участвует только в дедупликации и связи, не выбирает бизнес-ветку.
models::Shipment ShipmentsComponent::CreateShipmentFromSource(
    const boost::uuids::uuid& organization, const platform::auth::Identity& actor,
    const models::CreateShipmentRequest& body, const ShipmentSource& source,
    const json::Value& document) const {
    const auto settings = settings_.Effective(organization, std::optional{body.customer_id});

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Источник занимается одной вставкой; повтор того же источника ждёт фиксации первой
    // транзакции и читает уже привязанную поставку.
    const auto claimed =
        transaction.Execute(sql::kClaimSourceShipment, organization, source.Producer, source.Type,
                            source.Id, source.ManualIdempotencyKey, document);
    if (claimed.IsEmpty()) {
        const auto saved =
            transaction.Execute(sql::kFindSourceShipment, organization, source.Producer,
                                source.Type, source.Id, source.ManualIdempotencyKey);
        const auto shipment_id = ValidateShipmentReplay(saved, document);
        if (!shipment_id.has_value())
            throw std::logic_error{"Занятый источник поставки не найден"};
        const auto shipment = converters::Convert(
            transaction.Execute(sql::kGetShipment, organization, shipment_id.value())
                .AsSingleRow<models::pg::ShipmentRaw>());
        transaction.Commit();
        return shipment;
    }

    const auto dictionaries = dictionaries_.Get();
    const auto result =
        InsertShipment(transaction, organization, body, settings,
                       settings_.GetContainerTypes(/* include_inactive = */ true), *dictionaries);
    transaction.Execute(sql::kLinkSourceShipment, organization, source.Producer, source.Type,
                        source.Id, source.ManualIdempotencyKey, result.id);

    platform::audit::Record(transaction, organization, actor, audit::kCreateShipment, result.id,
                            result.revision, body, result);
    storage::outbox::QueueRouteProjection(transaction, organization, result);
    storage::outbox::QueueShipmentCreated(transaction, organization, actor, result);
    transaction.Commit();
    return result;
}

std::optional<models::Shipment> ShipmentsComponent::FindManualShipmentReplay(
    const boost::uuids::uuid& organization, const models::CreateShipmentRequest& request,
    const ShipmentSource& source, const json::Value& document) const {
    if (const auto saved = storage::idempotency::FindSavedReplay(cluster_, organization,
                                                                 audit::kCreateShipment, request);
        saved.has_value())
        return saved;
    return FindCreatedShipment(organization, source, document);
}

models::Shipment ShipmentsComponent::GetShipment(const boost::uuids::uuid& organization,
                                                 const boost::uuids::uuid& shipment_id,
                                                 bool include_voyages) const {
    auto tx = cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto rows = tx.Execute(sql::kGetShipment, organization, shipment_id);
    if (rows.IsEmpty())
        throw ApiError<404>{"not_found", "Поставка не найдена"};
    auto shipment = converters::Convert(rows.AsSingleRow<models::pg::ShipmentRaw>());
    if (include_voyages && HasSeaSegment(shipment))
        shipment.confirmed_voyages = voyages_.GetConfirmedVoyages(tx, organization, shipment.id);
    tx.Commit();
    return shipment;
}

std::vector<models::ShipmentEvent>
ShipmentsComponent::GetHistory(const boost::uuids::uuid& organization,
                               const models::ShipmentHistoryRequest& request) const {
    // Поставки не удаляются, поэтому наличие и история читаются в одном снимке.
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (transaction.Execute(sql::kGetShipment, organization, request.shipment_id).IsEmpty())
        throw ApiError<404>{"not_found", "Поставка не найдена"};
    const auto entries = platform::audit::List(transaction, organization, audit::kShipmentHistory,
                                               request.shipment_id, request.before, request.limit);
    transaction.Commit();
    return converters::ConvertHistory(entries);
}

models::ShipmentRouteSnapshot
ShipmentsComponent::GetShipmentRouteSnapshot(const boost::uuids::uuid& organization,
                                             const boost::uuids::uuid& shipment_id) const {
    const auto rows = cluster_->Execute(pg::ClusterHostType::kMaster,
                                        sql::kGetShipmentRouteSnapshot, organization, shipment_id);
    if (rows.IsEmpty())
        throw ApiError<404>{"not_found", "Поставка не найдена"};

    const auto row = rows.AsSingleRow<models::ShipmentRouteSnapshotRow>(pg::kRowTag);
    models::ShipmentRouteSnapshot result{
        .Revision = row.Revision, .RouteSegments = {}, .UsageVersion = row.UsageVersion};
    result.RouteSegments.reserve(row.RouteSegments.size());
    for (const auto& segment : row.RouteSegments)
        result.RouteSegments.push_back(converters::Convert(segment));
    return result;
}

models::Shipment
ShipmentsComponent::UpdateShipment(const boost::uuids::uuid& organization,
                                   const platform::auth::Identity& actor,
                                   const models::UpdateShipmentRequest& request,
                                   const std::optional<std::int64_t>& route_usage_version) const {
    const auto rules = settings_.LoadRules(organization);
    try {
        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        const auto current =
            transaction.Execute(sql::kLockShipment, organization, request.shipment_id);
        if (current.IsEmpty())
            throw ApiError<404>{"not_found", "Поставка не найдена"};

        const auto previous = current.AsSingleRow<models::pg::ShipmentRaw>();
        domain::CheckRevision(previous.Revision, request.expected_revision);
        const auto card = domain::UpdateShipmentCard(request, previous);
        const auto dictionaries = dictionaries_.Get();

        if (route_usage_version.has_value()) {
            const auto current_usage =
                transaction.Execute(sql::kGetRouteUsageVersion, organization, request.shipment_id)
                    .AsSingleRow<std::int64_t>();
            if (current_usage != route_usage_version.value())
                throw ApiError<409>{
                    "route_usage_changed",
                    "Данные участков изменились. Обновите поставку и повторите сохранение"};
        }

        domain::ValidateCard(card, settings_.Resolve(organization, card.CustomerId, rules),
                             *dictionaries, &previous);

        auto result =
            converters::Convert(transaction
                                    .Execute(sql::kUpdateShipment, organization,
                                             request.shipment_id, request.expected_revision, card)
                                    .AsSingleRow<models::pg::ShipmentRaw>());
        if (card.CargoDescription != previous.CargoDescription ||
            card.CustomerId != previous.CustomerId)
            RememberCargo(transaction, organization, card.CustomerId, card.CargoDescription);
        platform::audit::Record(transaction, organization, actor, audit::kUpdateShipment, result.id,
                                result.revision, request, result);
        storage::outbox::QueueRouteProjection(transaction, organization, result);
        storage::outbox::QueueRouteChanged(transaction, organization, actor,
                                           converters::Convert(previous), result);
        if (actor.Permissions.contains(std::string(permissions::SHIPMENTS_READ_VOYAGES)) &&
            HasSeaSegment(result))
            result.confirmed_voyages =
                voyages_.GetConfirmedVoyages(transaction, organization, result.id);
        transaction.Commit();
        return result;
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw ApiError<409>{"number_exists", "Номер поставки уже занят"};
    }
}

std::vector<models::TransportationContext> ShipmentsComponent::GetTransportationContexts(
    const boost::uuids::uuid& organization,
    const std::vector<boost::uuids::uuid>& shipment_ids) const {
    const auto rows = cluster_->Execute(pg::ClusterHostType::kMaster, sql::kTransportationContexts,
                                        organization, shipment_ids);
    std::vector<models::TransportationContext> result;
    result.reserve(rows.Size());
    for (const auto& shipment : rows.AsSetOf<models::pg::ShipmentRaw>()) {
        models::TransportationContext context{.carriage_terms = shipment.CarriageTerms,
                                              .incoterms = shipment.Incoterms,
                                              .loading = shipment.Loading,
                                              .revision = shipment.Revision,
                                              .route_segments = {},
                                              .shipment_id = shipment.Id};
        context.route_segments.reserve(shipment.RouteSegments.size());
        for (const auto& segment : shipment.RouteSegments)
            context.route_segments.push_back(converters::Convert(segment));
        result.push_back(std::move(context));
    }
    return result;
}

void ShipmentsComponent::RegisterRouteUsage(
    const boost::uuids::uuid& organization,
    const models::RegisterRouteUsageRequest& request) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto rows = transaction.Execute(sql::kLockShipment, organization, request.shipment_id);
    if (rows.IsEmpty())
        throw ApiError<404>{"not_found", "Поставка не найдена"};
    const auto shipment = rows.AsSingleRow<models::pg::ShipmentRaw>();
    if (shipment.Revision != request.expected_revision)
        throw ApiError<409>{"shipment_revision_conflict",
                            "Поставка изменилась. Обновите перевозку и повторите сохранение"};
    for (const auto& id : request.segment_ids) {
        const auto found =
            std::find_if(shipment.RouteSegments.begin(), shipment.RouteSegments.end(),
                         [&](const auto& segment) { return segment.Id == id; });
        if (found == shipment.RouteSegments.end())
            throw ApiError<409>{"route_changed", "Маршрут поставки изменён. Обновите перевозку"};
    }
    transaction.Execute(sql::kRegisterRouteUsage, organization, request.shipment_id);
    transaction.Commit();
}
}  // namespace shipments
