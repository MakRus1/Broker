#include <components/cards.hpp>
#include <components/contacts.hpp>
#include <components/inquiries.hpp>
#include <components/proposals.hpp>
#include <components/sales_history.hpp>
#include <components/sales_registry.hpp>
#include <components/settings.hpp>
#include <userver/clients/dns/component.hpp>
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

#include <components/rfq.hpp>
#include <components/shipment_dispatcher.hpp>
#include <platform/telemetry.hpp>
#include <userver/otlp/logs/component.hpp>
#include <userver/server/handlers/server_monitor.hpp>
#include <userver/ugrpc/client/client_factory_component.hpp>
#include <userver/ugrpc/client/component_list.hpp>

#include <openapi/handlers.hpp>

#include <manifest/components.hpp>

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

    sales::manifest::AppendComponents(component_list);

    component_list.Append<platform::auth::ServiceTokenProvider>();
    component_list.Append<sales::ShipmentDispatcher>();
    component_list.Append<sales::RfqComponent>();
    component_list.Append<sales::SalesRegistry>();
    component_list.Append<sales::SalesHistoryComponent>();
    component_list.Append<sales::CardsComponent>();
    component_list.Append<sales::ContactsComponent>();
    component_list.Append<sales::InquiriesComponent>();
    component_list.Append<sales::ProposalsComponent>();
    component_list.Append<sales::SettingsComponent>();

    component_list = sales::openapi::AppendGeneratedHandlers(component_list);

    return userver::utils::DaemonMain(argc, argv, component_list);
}
