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

#include <components/cargo_suggestions.hpp>
#include <components/cargo_suggestions_cleanup.hpp>
#include <components/container_plan.hpp>
#include <components/settings.hpp>
#include <components/shipment_registry.hpp>
#include <components/shipment_routes.hpp>
#include <components/shipments.hpp>
#include <components/transportation_dispatcher.hpp>
#include <components/transportation_operations.hpp>
#include <openapi/handlers.hpp>
#include <platform/notifications/dispatcher.hpp>

#include <platform/auth/service_token.hpp>

#include <manifest/components.hpp>

namespace {
using NotificationDispatcher =
    platform::notifications::Dispatcher<shipments::clients::notifications::Component,
        shipments::clients::notifications::ApiInternalV1EventsPublish::Request>;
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

    shipments::manifest::AppendComponents(component_list);

    component_list.Append<platform::auth::ServiceTokenProvider>();
    component_list.Append<shipments::TransportationDispatcher>();
    component_list.Append<NotificationDispatcher>();
    component_list.Append<shipments::CargoSuggestionsCleanup>();
    component_list.Append<shipments::ShipmentRoutes>();
    component_list.Append<shipments::ShipmentsComponent>();
    component_list.Append<shipments::ShipmentRegistryComponent>();
    component_list.Append<shipments::DictionariesCache>();
    component_list.Append<shipments::SettingsComponent>();
    component_list.Append<shipments::ContainerPlanComponent>();
    component_list.Append<shipments::TransportationOperationsComponent>();
    component_list.Append<shipments::CargoSuggestionsComponent>();
    component_list = shipments::openapi::AppendGeneratedHandlers(component_list);

    return userver::utils::DaemonMain(argc, argv, component_list);
}
