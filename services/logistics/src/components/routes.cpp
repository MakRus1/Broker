#include <components/inherited_route.hpp>
#include <components/rail_route.hpp>
#include <components/route_integrations.hpp>
#include <components/route_validation.hpp>
#include <components/routes.hpp>
#include <converters/route.hpp>
#include <converters/transportations.hpp>
#include <domain/audit.hpp>
#include <models/errors.hpp>
#include <platform/auth/identity.hpp>
#include <storage/route_usage.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/utils/text.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

RoutesComponent::RoutesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()),
      integrations_(context.FindComponent<RouteIntegrations>()) {}

models::Transportation RoutesComponent::SaveRoute(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, std::string_view access_token,
    models::SetRouteRequest& request, const models::ShipmentContext& source,
    models::Transportation result) const {
    const bool uses_route = PrepareRouteWrite(access_token, request, source, result);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    if (uses_route)
        storage::route_usage::LockShipmentRoute(transaction, organization, source);
    const auto updated = transaction.Execute(sql::kUpdateRouteSegments, organization, result.id,
        request.expected_revision, converters::ToStoredRoute(result.route_segments));
    if (updated.IsEmpty())
        throw RevisionConflict{};
    result.revision = updated.AsSingleRow<std::int64_t>();
    platform::audit::Record(transaction, organization, identity, audit::kSetRoute, result.id,
        result.revision, request, result);
    transaction.Commit();
    return result;
}

bool RoutesComponent::PrepareRouteWrite(std::string_view access_token,
    models::SetRouteRequest& request, const models::ShipmentContext& source,
    models::Transportation& result) const {
    route_rules::InheritRoute(result, source);
    route_rules::ValidateRoute(request);
    integrations_.PrepareRoute(access_token, request, result);
    const auto& segments = request.route_segments;
    if (segments.size() != source.route_segments.size())
        throw platform::ApiError<409>{
            "inherited_route", "Состав маршрута изменяется только в поставке"};
    for (std::size_t i = 0; i < source.route_segments.size(); ++i) {
        const auto& input = segments[i];
        const auto& stage = source.route_segments[i];
        if (input.id != stage.id || models::EnumValue(input.mode) != stage.type)
            throw platform::ApiError<409>{
                "inherited_route", "Порядок и типы участков изменяются только в поставке"};
    }

    bool uses_route = false;
    for (std::size_t i = 0; i < segments.size(); ++i) {
        auto& stored = result.route_segments[i];
        const auto& input = segments[i];
        auto value = converters::Convert(input);
        value.sea_unloading_date = input.sea_unloading_date.has_value()
            ? input.sea_unloading_date.value()
            : stored.sea_unloading_date;
        uses_route = uses_route || route_rules::HasRouteData(value);

        value.inherited = stored.inherited;
        value.plan = stored.plan;
        value.sea = stored.sea;
        value.air = stored.air;
        value.actual_departure_at = stored.actual_departure_at;
        value.actual_arrival_at = stored.actual_arrival_at;
        route_rules::ValidateActualTimes(value);
        stored = std::move(value);
    }

    return uses_route;
}
}  // namespace logistics
