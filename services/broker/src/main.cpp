#include <cstdlib>
#include <string_view>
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
#ifdef BROKER_TRACE_TESTS
#include <trace_probe.hpp>
#endif
#include <userver/otlp/logs/component.hpp>
#include <userver/server/handlers/server_monitor.hpp>
#include <userver/ugrpc/client/client_factory_component.hpp>
#include <userver/ugrpc/client/component_list.hpp>

#include <openapi/handlers.hpp>
#include <transport/grpc/hello_grpc.hpp>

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

#ifdef BROKER_TRACE_TESTS
    // Testsuite включает вспомогательную ручку вместе с ее конфигурацией.
    const auto* trace_tests = std::getenv("BROKER_TRACE_TESTS");
    if (trace_tests && std::string_view{trace_tests} == "1") {
        component_list.Append<broker::TraceProbe>()
            .Append<userver::ugrpc::client::ClientFactoryComponent>("grpc-probe-factory");
    }
#endif

    broker::manifest::AppendComponents(component_list);

    component_list.Append<broker::HelloGrpc>();
    component_list = broker::openapi::AppendGeneratedHandlers(component_list);

    return userver::utils::DaemonMain(argc, argv, component_list);
}
