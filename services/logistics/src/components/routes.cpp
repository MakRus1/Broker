#include <components/routes.hpp>
#include <converters/railway_station.hpp>
#include <domain/audit.hpp>
#include <domain/route_execution.hpp>
#include <logistics/sql_queries.hpp>
#include <models/errors.hpp>
#include <platform/http_client.hpp>
#include <storage/transportations.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;
namespace execution = domain::route_execution;

RoutesComponent::RoutesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      transport_locations_(
          context.FindComponent<clients::transport_locations::Component>().GetClient()) {}

models::Transportation RoutesComponent::SaveSegment(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, std::string_view access_token,
    const models::SaveRouteSegmentRequest& request, const models::Transportation& current) const {
    const auto& previous = execution::FindSegment(current, request.route_segment_id);
    auto segment = execution::ApplySave(previous, request);
    execution::Validate(segment);
    ValidateCounterparties(access_token, segment, previous);
    execution::ResolveRailwayStations(segment, previous,
        FindRailwayStations(access_token, execution::RailwayStationIds(segment)));
    return Write(organization, identity, audit::kSaveRouteSegment, request, segment);
}

models::Transportation RoutesComponent::RecordActual(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::RecordActualRequest& request,
    const models::Transportation& current) const {
    const auto segment =
        execution::ApplyActual(execution::FindSegment(current, request.route_segment_id),
            request.event_kind, request.occurred_at, execution::ActualChange::Record);
    execution::Validate(segment);
    return Write(organization, identity, audit::kRecordActual, request, segment);
}

models::Transportation RoutesComponent::CorrectActual(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::CorrectActualRequest& request,
    const models::Transportation& current) const {
    const auto segment =
        execution::ApplyActual(execution::FindSegment(current, request.route_segment_id),
            request.event_kind, request.occurred_at, execution::ActualChange::Correction);
    execution::Validate(segment);
    return Write(organization, identity, audit::kCorrectActual, request, segment);
}

// Участок мог измениться в поставке после чтения перевозки: тогда внешний ключ исполнения
// отклоняет запись, и пользователь повторяет её по свежему маршруту.
template <typename Request>
models::Transportation RoutesComponent::Write(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity,
    platform::audit::Action<models::Transportation> action, const Request& request,
    const models::RouteSegment& segment) const {
    const auto stored = execution::ToStored(segment);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    try {
        const auto written = stored.has_value()
            ? transaction.Execute(sql::kSaveRouteSegmentExecution, organization,
                  request.transportation_id, request.expected_revision, segment.id,
                  std::string{models::EnumValue(segment.mode)}, stored.value())
            : transaction.Execute(sql::kRemoveRouteSegmentExecution, organization,
                  request.transportation_id, request.expected_revision, segment.id);
        if (written.IsEmpty())
            throw RevisionConflict{};
    } catch (const pg::ForeignKeyViolation&) {
        throw platform::ApiError<409>{"route_segment_changed",
            "Участок изменён в поставке. Обновите перевозку и повторите сохранение"};
    }
    auto result =
        storage::transportations::Load(transaction, organization, request.transportation_id);
    platform::audit::Record(transaction, organization, identity, action, request, result);
    transaction.Commit();
    return result;
}

void RoutesComponent::ValidateCounterparties(std::string_view access_token,
    const models::RouteSegment& next, const models::RouteSegment& previous) const {
    const auto old = execution::Counterparties(previous);
    for (const auto& id : execution::Counterparties(next)) {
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

models::RailwayStations RoutesComponent::FindRailwayStations(
    std::string_view access_token, const std::vector<boost::uuids::uuid>& ids) const {
    models::RailwayStations stations;
    if (ids.empty())
        return stations;
    const auto response =
        transport_locations_.ApiV1RailwayStationsGetBatch({.body = {.ids = ids}}, access_token);
    for (const auto& value : response.items)
        stations.emplace(value.id, converters::Convert(value));
    return stations;
}
}  // namespace logistics
