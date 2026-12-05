#include <components/actual_changes.hpp>
#include <components/actuals.hpp>
#include <components/inherited_route.hpp>
#include <converters/route.hpp>
#include <domain/audit.hpp>
#include <models/errors.hpp>
#include <platform/auth/identity.hpp>
#include <storage/route_usage.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;

ActualsComponent::ActualsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()) {
}

template <typename Request>
models::Transportation ActualsComponent::ApplyActualChange(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const Request& request,
    const models::ShipmentContext& source, route_rules::ActualChange change,
    models::Transportation result) const {
    route_rules::InheritRoute(result, source);
    route_rules::ApplyActual(
        result, request.route_segment_id, request.event_kind, request.occurred_at, change);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Факт пишется по участку поставки: маршрут не должен был измениться после чтения.
    storage::route_usage::LockShipmentRoute(transaction, organization, source);
    const pg::ResultSet updated = transaction.Execute(sql::kUpdateRouteSegments, organization,
        result.id, request.expected_revision, converters::ToStoredRoute(result.route_segments));
    if (updated.IsEmpty())
        throw RevisionConflict{};
    result.revision = updated.AsSingleRow<std::int64_t>();

    platform::audit::Record(transaction, organization, identity,
        change == route_rules::ActualChange::Record ? audit::kRecordActual : audit::kCorrectActual,
        result.id, result.revision, request, result);
    transaction.Commit();
    return result;
}

models::Transportation ActualsComponent::RecordActual(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const models::RecordActualRequest& request,
    const models::ShipmentContext& source, models::Transportation current) const {
    return ApplyActualChange(organization, actor, request, source,
        route_rules::ActualChange::Record, std::move(current));
}

models::Transportation ActualsComponent::CorrectActual(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const models::CorrectActualRequest& request,
    const models::ShipmentContext& source, models::Transportation current) const {
    return ApplyActualChange(organization, actor, request, source,
        route_rules::ActualChange::Correction, std::move(current));
}
}  // namespace logistics
