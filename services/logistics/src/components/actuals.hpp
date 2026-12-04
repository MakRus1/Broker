#pragma once
#include <components/actual_changes.hpp>
#include <models/shipment_context.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace logistics {
class ActualsComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "transportation-actuals";
    ActualsComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::Transportation RecordActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::RecordActualRequest&,
        const models::ShipmentContext&, models::Transportation current) const;
    models::Transportation CorrectActual(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const models::CorrectActualRequest&,
        const models::ShipmentContext&, models::Transportation current) const;

  private:
    template <typename Request>
    models::Transportation ApplyActualChange(const boost::uuids::uuid& organization,
        const platform::auth::Identity&, const Request&, const models::ShipmentContext&,
        route_rules::ActualChange, models::Transportation current) const;
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::ActualsComponent> = true;
