#include <converters/shipments.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportation_operations/create/view.hpp>

namespace web_bff::views::api::v1::transportation_operations::create {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1TransportationOperationsCreate;
    const auto result = deps.shipments.ApiV1TransportationOperationsCreate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response202{.operation = Convert(result.operation)};
}
}  // namespace web_bff::views::api::v1::transportation_operations::create
