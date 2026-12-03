#include <components/document_parties.hpp>
#include <components/financial_history.hpp>
#include <components/financial_labels.hpp>
#include <components/invoices.hpp>
#include <components/payments.hpp>
#include <components/service_charges.hpp>
#include <components/settings.hpp>
#include <components/settlements.hpp>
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

#include <platform/telemetry.hpp>
#include <userver/otlp/logs/component.hpp>
#include <userver/server/handlers/server_monitor.hpp>
#include <userver/ugrpc/client/client_factory_component.hpp>
#include <userver/ugrpc/client/component_list.hpp>

#include <components/exchange_rates.hpp>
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

    finance::manifest::AppendComponents(component_list);
    component_list.Append<userver::components::HttpClient>("cbr-http-client");
    component_list.Append<finance::ExchangeRates>();

    component_list.Append<finance::DocumentPartiesComponent>();
    component_list.Append<finance::FinancialLabelsComponent>();
    component_list.Append<finance::ServiceChargesComponent>();
    component_list.Append<finance::InvoicesComponent>();
    component_list.Append<finance::PaymentsComponent>();
    component_list.Append<finance::SettingsComponent>();
    component_list.Append<finance::SettlementsComponent>();
    component_list.Append<finance::FinancialHistoryComponent>();
    component_list = finance::openapi::AppendGeneratedHandlers(component_list);

    return userver::utils::DaemonMain(argc, argv, component_list);
}
