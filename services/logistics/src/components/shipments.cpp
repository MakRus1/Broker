#include <algorithm>
#include <boost/uuid/string_generator.hpp>
#include <components/shipments.hpp>
#include <configs/keys.hpp>
#include <converters/json.hpp>
#include <converters/route_details.hpp>
#include <converters/route_locations.hpp>
#include <converters/shipments.hpp>
#include <domain/audit.hpp>
#include <domain/revision.hpp>
#include <domain/shipment_card.hpp>
#include <logistics/sql_queries.hpp>
#include <models/pg/shipment_data.hpp>
#include <models/pg/shipment_dictionary_value.hpp>
#include <models/pg/shipment_raw.hpp>
#include <models/shipment_source_record.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/document_number.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <platform/text.hpp>
#include <set>
#include <storage/idempotency.hpp>
#include <storage/outbox.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/text.hpp>

namespace {
namespace models = logistics::models;
namespace sql = logistics::sql;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
using platform::ApiError;

std::string GenerateShipmentNumber(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, userver::utils::datetime::Date date,
    const auto& settings) {
    const auto period = platform::DocumentNumberPeriod(date, settings.ResetNumberYearly);
    const auto sequence = transaction.Execute(sql::kNextShipmentNumber, organization, period)
                              .template AsSingleRow<std::int64_t>();
    const auto result = platform::FormatDocumentNumber(settings.NumberTemplate, date, sequence);
    if (result.size() > 128)
        throw platform::ApiError<400>{"invalid_number_template", "Слишком длинный номер поставки"};
    return result;
}

// Карточка поставки в транзакции сценария; запросы записи возвращают только идентификатор.
models::pg::ShipmentRaw ReadShipment(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) {
    const auto rows = transaction.Execute(sql::kGetShipment, organization, shipment_id);
    if (rows.IsEmpty())
        throw ApiError<404>{"not_found", "Поставка не найдена"};
    return rows.AsSingleRow<models::pg::ShipmentRaw>();
}

std::set<boost::uuids::uuid> RouteCounterparties(
    const std::vector<models::ShipmentRouteSegment>& segments) {
    std::set<boost::uuids::uuid> ids;
    const auto add = [&](const auto& id) {
        if (id.has_value())
            ids.insert(id.value());
    };
    for (const auto& segment : segments) {
        if (segment.sea.has_value()) {
            add(segment.sea.value().departure_terminal_id);
            add(segment.sea.value().arrival_terminal_id);
        }
        if (segment.air.has_value())
            add(segment.air.value().carrier_id);
    }
    return ids;
}

void RememberCargo(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& customer, const std::optional<std::string>& description) {
    if (description.has_value())
        transaction.Execute(sql::kRememberCargo, organization, customer, description.value(),
            userver::utils::text::ToLower(description.value()));
}

models::Shipment InsertShipment(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::CreateShipmentRequest& body,
    const configs::ShipmentSettings& settings, const std::vector<std::string>& container_types,
    const logistics::ShipmentDictionaryValues& dictionaries) {
    auto card = logistics::domain::CreateShipmentCard(body, settings);
    logistics::domain::ValidateCard(card, settings, dictionaries);

    card.Number = body.number.has_value()
        ? userver::utils::text::Trim(body.number.value())
        : GenerateShipmentNumber(transaction, organization, card.ShipmentDate, settings);
    if (card.Number.empty())
        throw platform::ApiError<400>{"invalid_number", "Укажите номер поставки"};

    const auto shipment_id = transaction.Execute(sql::kCreateShipment, organization, card)
                                 .AsSingleRow<boost::uuids::uuid>();
    if (!card.RouteSegments.empty())
        transaction.Execute(sql::kSaveShipmentRoute, organization, shipment_id, card.RouteSegments);
    if (settings.PlannedContainers && body.planned_containers.has_value()) {
        std::set<std::pair<std::string, models::ContainerOwnership>> positions;
        for (const auto& item : body.planned_containers.value()) {
            if (!positions.emplace(item.container_type_code, item.container_ownership).second)
                throw platform::ApiError<400>{"duplicate_container_position",
                    "Укажите одну позицию для каждого типа контейнера и принадлежности"};
            if (std::ranges::find(container_types, item.container_type_code) ==
                container_types.end())
                throw platform::ApiError<400>{
                    "invalid_container_type", "Тип контейнера отсутствует в справочнике"};
        }
        transaction.Execute(sql::kAddPlannedItems, organization, shipment_id,
            userver::formats::json::ValueBuilder(body.planned_containers.value()).ExtractValue());
    }
    RememberCargo(transaction, organization, card.CustomerId, card.CargoDescription);
    return logistics::converters::Convert(ReadShipment(transaction, organization, shipment_id));
}

std::optional<boost::uuids::uuid> ValidateShipmentReplay(
    const pg::ResultSet& saved, const json::Value& document) {
    if (saved.IsEmpty())
        return std::nullopt;
    const auto stored = saved.AsSingleRow<models::ShipmentSourceRecord>(pg::kRowTag);
    const auto normalized = [&] {
        if (stored.Payload.HasMember("shipment"))
            return logistics::converters::Document(models::ParseModelJson(
                stored.Payload, std::type_identity<models::EnsureShipmentRequest>{}));
        return logistics::converters::Document(models::ParseModelJson(
            stored.Payload, std::type_identity<models::CreateShipmentRequest>{}));
    };
    if (stored.Payload != document && normalized() != document)
        throw platform::ApiError<409>{
            "idempotency_conflict", "Ключ уже использован с другими данными"};
    return stored.ShipmentId;
}

}  // namespace

namespace logistics {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

ShipmentsComponent::ShipmentsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()),
      settings_(context.FindComponent<SettingsComponent>()),
      dictionaries_(context.FindComponent<DictionariesCache>()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      organizations_(context.FindComponent<clients::organizations::Component>().GetClient()),
      transport_locations_(
          context.FindComponent<clients::transport_locations::Component>().GetClient()) {}

models::Shipment ShipmentsComponent::GetShipment(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment_id) const {
    const auto rows = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kGetShipment, organization, shipment_id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"not_found", "Поставка не найдена"};
    return converters::Convert(rows.AsSingleRow<models::pg::ShipmentRaw>());
}

std::vector<models::HistoryEvent> ShipmentsComponent::GetHistory(
    const boost::uuids::uuid& organization, const models::ShipmentHistoryRequest& request) const {
    // Поставки не удаляются, поэтому наличие и история читаются в одном снимке.
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (transaction.Execute(sql::kGetShipment, organization, request.shipment_id).IsEmpty())
        throw platform::ApiError<404>{"not_found", "Поставка не найдена"};
    auto events = audit::kShipmentHistory.Read<models::HistoryEvent>(
        transaction, organization, request.shipment_id, request.before, request.limit);
    transaction.Commit();
    return events;
}

models::ShipmentSettings ShipmentsComponent::GetSettings(const boost::uuids::uuid& organization,
    std::string_view access_token, const std::optional<boost::uuids::uuid>& customer) const {
    auto settings = settings_.Effective(organization, customer);
    return {.customer_logist = customer.has_value()
            ? GetCustomerLogist(access_token, customer.value())
            : std::nullopt,
        .number_template = std::move(settings.NumberTemplate),
        .planned_containers = settings.PlannedContainers,
        .reset_number_yearly = settings.ResetNumberYearly,
        .route_types = std::move(settings.RouteTypes),
        .statuses = std::move(settings.Statuses)};
}

models::Shipment ShipmentsComponent::CreateShipment(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, std::string_view access_token,
    models::CreateShipmentRequest body) const {
    // Повтор сравнивается с запросом в том виде, в каком его прислали.
    const auto source = ShipmentSource::Manual(body.idempotency_key);
    const auto document = converters::Document(body);
    if (auto saved = storage::idempotency::FindSavedReplay(
            cluster_, organization, audit::kCreateShipment, body);
        saved.has_value())
        return std::move(saved.value());
    if (auto created = FindCreatedShipment(organization, source, document); created.has_value())
        return std::move(created.value());

    const auto logist = body.logist.has_value() ? platform::TrimToOptional(body.logist.value())
                                                : GetCustomerLogist(access_token, body.customer_id);
    ValidateLogist(organization, access_token, logist);
    if (body.route_segments.has_value())
        ResolveRoute(access_token, body.route_segments.value(), {});
    body.logist = logist;

    return CreateShipmentFromSource(organization, actor, body, source, document);
}

models::Shipment ShipmentsComponent::EnsureCreated(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const ShipmentSource& source,
    const models::EnsureShipmentRequest& command) const {
    const auto document = converters::Document(command);
    if (auto created = FindCreatedShipment(organization, source, document); created.has_value())
        return std::move(created.value());
    return CreateShipmentFromSource(organization, actor, command.shipment, source, document);
}

models::Shipment ShipmentsComponent::UpdateShipment(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, std::string_view access_token,
    models::UpdateShipmentRequest request) const {
    if (request.logist.has_value())
        ValidateLogist(
            organization, access_token, platform::TrimToOptional(request.logist.value()));
    if (request.route_segments.has_value()) {
        // Внешние проверки идут до транзакции по прочитанной карточке; редакция под
        // блокировкой сверяется ещё раз.
        const auto current = GetShipment(organization, request.shipment_id);
        domain::CheckRevision(current.revision, request.expected_revision);
        ResolveRoute(access_token, request.route_segments.value(), current.route_segments);
    }

    const auto rules = settings_.LoadRules(organization);
    try {
        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        if (transaction.Execute(sql::kLockShipment, organization, request.shipment_id).IsEmpty())
            throw platform::ApiError<404>{"not_found", "Поставка не найдена"};
        const auto previous = ReadShipment(transaction, organization, request.shipment_id);
        domain::CheckRevision(previous.Revision, request.expected_revision);
        const auto card = domain::UpdateShipmentCard(request, previous);
        const auto dictionaries = dictionaries_.Get();

        domain::ValidateCard(card, settings_.Resolve(organization, card.CustomerId, rules),
            *dictionaries, &previous);

        if (request.route_segments.has_value()) {
            // Участок с исполнением перевозки не удаляется и не меняет тип: это держит
            // внешний ключ исполнения.
            try {
                transaction.Execute(
                    sql::kSaveShipmentRoute, organization, request.shipment_id, card.RouteSegments);
            } catch (const userver::storages::postgres::ForeignKeyViolation&) {
                throw platform::ApiError<409>{"route_segment_in_use",
                    "Нельзя удалить или изменить тип участка с данными перевозок"};
            }
        }
        transaction.Execute(sql::kUpdateShipment, organization, request.shipment_id,
            request.expected_revision, card);
        const auto result =
            converters::Convert(ReadShipment(transaction, organization, request.shipment_id));
        if (card.CargoDescription != previous.CargoDescription ||
            card.CustomerId != previous.CustomerId)
            RememberCargo(transaction, organization, card.CustomerId, card.CargoDescription);
        platform::audit::Record(transaction, organization, actor, audit::kUpdateShipment, result.id,
            result.revision, request, result);
        storage::outbox::QueueRouteChanged(
            transaction, organization, actor, converters::Convert(previous), result);
        transaction.Commit();
        return result;
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw platform::ApiError<409>{"number_exists", "Номер поставки уже занят"};
    }
}

std::optional<std::string> ShipmentsComponent::GetCustomerLogist(
    std::string_view access_token, const boost::uuids::uuid& customer) const try {
    namespace api = clients::counterparties::ApiV1CounterpartiesGet;
    const auto result = counterparties_.ApiV1CounterpartiesGet(
        api::Request{.body = {.id = customer}}, access_token);

    return result.counterparty.logist.value_or(std::nullopt);
} catch (const platform::http::ErrorByStatus<404>&) {

    throw platform::ApiError<400>{"invalid_customer", "Клиент не найден в организации"};
}

void ShipmentsComponent::ValidateLogist(const boost::uuids::uuid& organization,
    std::string_view access_token, const std::optional<std::string>& subject) const {
    if (!subject)
        return;

    const auto employees = organizations_.ApiOrganizationsEmployeesList(
        {.body = {.limit = 1, .organization_id = organization, .subject = subject}}, access_token);
    if (employees.items.empty())
        throw platform::ApiError<400>{
            "invalid_logist", "Выберите действующего сотрудника организации"};
}

void ShipmentsComponent::ResolveRoute(std::string_view access_token,
    std::vector<models::ShipmentRouteSegment>& segments,
    const std::vector<models::ShipmentRouteSegment>& previous) const {
    const auto locations = LoadRouteLocations(access_token, segments);
    domain::route_plan::ResolveRouteDetails(segments, previous, locations);
    ValidateRouteCounterparties(access_token, segments, previous);
}

void ShipmentsComponent::ValidateRouteCounterparties(std::string_view access_token,
    const std::vector<models::ShipmentRouteSegment>& segments,
    const std::vector<models::ShipmentRouteSegment>& previous) const {
    // Контрагент, уже сохранённый в маршруте, повторно не проверяется: архивирование
    // не должно мешать править остальной маршрут.
    const auto old = RouteCounterparties(previous);
    for (const auto& id : RouteCounterparties(segments)) {
        if (old.contains(id))
            continue;
        try {
            const auto response =
                counterparties_.ApiV1CounterpartiesGet({.body = {.id = id}}, access_token);
            if (response.counterparty.archived)
                throw platform::ApiError<400>{
                    "invalid_route_counterparty", "Выберите действующего контрагента организации"};
        } catch (const platform::http::ErrorByStatus<404>&) {
            throw platform::ApiError<400>{
                "invalid_route_counterparty", "Контрагент не найден в организации"};
        }
    }
}

domain::route_plan::RouteLocations ShipmentsComponent::LoadRouteLocations(
    std::string_view access_token,
    const std::vector<models::ShipmentRouteSegment>& segments) const {
    std::set<boost::uuids::uuid> ids;
    const auto add = [&](const auto& location) {
        if (location.has_value())
            ids.insert(location.value().id);
    };
    for (const auto& segment : segments) {
        if (segment.sea.has_value()) {
            add(segment.sea.value().pol);
            add(segment.sea.value().pod);
        }
        if (segment.air.has_value()) {
            add(segment.air.value().origin_airport);
            add(segment.air.value().destination_airport);
        }
    }

    domain::route_plan::RouteLocations result;
    if (ids.empty())
        return result;
    const auto response = transport_locations_.ApiV1RouteLocationsGetBatch(
        {.body = {.ids = {ids.begin(), ids.end()}}}, access_token);
    for (const auto& value : response.items) {
        auto location = converters::Convert(value);
        result.emplace(location.id, std::move(location));
    }
    return result;
}

std::optional<models::Shipment> ShipmentsComponent::FindCreatedShipment(
    const boost::uuids::uuid& organization, const ShipmentSource& source,
    const json::Value& document) const {
    const auto saved = cluster_->Execute(pg::ClusterHostType::kMaster, sql::kFindSourceShipment,
        organization, source.Producer, source.Type, source.Id, source.ManualIdempotencyKey);
    const auto shipment_id = ValidateShipmentReplay(saved, document);
    if (!shipment_id.has_value())
        return std::nullopt;
    return GetShipment(organization, shipment_id.value());
}

// Один сценарий для ручного создания и команд доверенных сервисов.
// Источник участвует только в дедупликации и связи, не выбирает бизнес-ветку.
models::Shipment ShipmentsComponent::CreateShipmentFromSource(
    const boost::uuids::uuid& organization, const platform::auth::Identity& actor,
    const models::CreateShipmentRequest& body, const ShipmentSource& source,
    const json::Value& document) const try {
    const auto settings = settings_.Effective(organization, std::optional{body.customer_id});

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Источник занимается одной вставкой; повтор того же источника ждёт фиксации первой
    // транзакции и читает уже привязанную поставку.
    const auto claimed = transaction.Execute(sql::kClaimSourceShipment, organization,
        source.Producer, source.Type, source.Id, source.ManualIdempotencyKey, document);
    if (claimed.IsEmpty()) {
        const auto saved = transaction.Execute(sql::kFindSourceShipment, organization,
            source.Producer, source.Type, source.Id, source.ManualIdempotencyKey);
        const auto shipment_id = ValidateShipmentReplay(saved, document);
        if (!shipment_id.has_value())
            throw std::logic_error{"Занятый источник поставки не найден"};
        const auto shipment =
            converters::Convert(ReadShipment(transaction, organization, shipment_id.value()));
        transaction.Commit();
        return shipment;
    }

    const auto dictionaries = dictionaries_.Get();
    const auto result = InsertShipment(transaction, organization, body, settings,
        settings_.GetContainerTypes(/* include_inactive = */ true), *dictionaries);
    transaction.Execute(sql::kLinkSourceShipment, organization, source.Producer, source.Type,
        source.Id, source.ManualIdempotencyKey, result.id);

    platform::audit::Record(transaction, organization, actor, audit::kCreateShipment, result.id,
        result.revision, body, result);
    storage::outbox::QueueShipmentCreated(transaction, organization, actor, result);
    transaction.Commit();
    return result;
} catch (const userver::storages::postgres::UniqueViolation&) {

    throw platform::ApiError<409>{"number_exists", "Номер поставки уже занят"};
}

}  // namespace logistics
