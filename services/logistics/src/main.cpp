#include <userver/clients/dns/component.hpp>
#include <userver/clients/http/component.hpp>
#include <userver/clients/http/component_list.hpp>
#include <userver/components/component.hpp>
#include <userver/components/component_list.hpp>
#include <userver/components/minimal_server_component_list.hpp>
#include <userver/congestion_control/component.hpp>
#include <userver/server/handlers/ping.hpp>
#include <userver/server/handlers/tests_control.hpp>
#include <userver/testsuite/testsuite_support.hpp>
#include <userver/ugrpc/server/component_list.hpp>
#include <userver/utils/daemon_run.hpp>

#include <platform/telemetry.hpp>
#include <userver/otlp/logs/component.hpp>
#include <userver/server/handlers/server_monitor.hpp>
#include <userver/ugrpc/client/client_factory_component.hpp>
#include <userver/ugrpc/client/component_list.hpp>

#include <components/actuals.hpp>
#include <components/cargo_suggestions.hpp>
#include <components/cargo_suggestions_cleanup.hpp>
#include <components/container_plan.hpp>
#include <components/route_integrations.hpp>
#include <components/routes.hpp>
#include <components/settings.hpp>
#include <components/shipment_registry.hpp>
#include <components/shipment_routes.hpp>
#include <components/shipments.hpp>
#include <components/transportation_registry.hpp>
#include <components/transportations.hpp>
#include <openapi/handlers.hpp>
#include <platform/notifications/dispatcher.hpp>

#include <platform/auth/service_token.hpp>

#include <manifest/components.hpp>

namespace {
using NotificationDispatcher =
    platform::notifications::Dispatcher<logistics::clients::notifications::Component,
        logistics::clients::notifications::ApiInternalV1EventsPublish::Request>;
}  // namespace

int main(int argc, char* argv[]) {
    auto component_list =
        userver::components::MinimalServerComponentList()
            .Append<userver::components::TestsuiteSupport>()
            .AppendComponentList(userver::clients::http::ComponentList())
            .Append<userver::clients::dns::Component>()
            .Append<userver::server::handlers::TestsControl>()
            .Append<userver::congestion_control::Component>()
            .Append<platform::HttpTelemetryFactory>()
            .Append<platform::HttpTelemetryPipeline>()
            .Append<userver::server::handlers::Ping>()
            .Append<userver::server::handlers::ServerMonitor>()
            .AppendComponentList(userver::ugrpc::client::MinimalComponentList())
            .Append<userver::ugrpc::client::ClientFactoryComponent>("grpc-otlp-factory")
            .Append<userver::otlp::LoggerComponent>();

    logistics::manifest::AppendComponents(component_list);

    component_list.Append<platform::auth::ServiceTokenProvider>();
    component_list.Append<NotificationDispatcher>();
    component_list.Append<logistics::CargoSuggestionsCleanup>();
    component_list.Append<logistics::ShipmentRoutes>();
    component_list.Append<logistics::ShipmentsComponent>();
    component_list.Append<logistics::ShipmentRegistryComponent>();
    component_list.Append<logistics::DictionariesCache>();
    component_list.Append<logistics::SettingsComponent>();
    component_list.Append<logistics::ContainerPlanComponent>();
    component_list.Append<logistics::CargoSuggestionsComponent>();
    component_list.Append<logistics::TransportationsComponent>();
    component_list.Append<logistics::TransportationRegistry>();
    component_list.Append<logistics::RoutesComponent>();
    component_list.Append<logistics::ActualsComponent>();
    component_list.Append<logistics::RouteIntegrations>();
    component_list = logistics::openapi::AppendGeneratedHandlers(component_list);

    return userver::utils::DaemonMain(argc, argv, component_list);
}
