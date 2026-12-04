#include <converters.hpp>
#include <converters/registry.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/contracts/filter_values/view.hpp>

namespace web_bff::views::api::v1::contracts::filter_values {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::contracts::ApiV1ContractsFilterValues;
    const auto response = deps.contracts.ApiV1ContractsFilterValues(
        api::Request{.body = {.after = request.body.after,
                         .candidates = request.body.candidates,
                         .field = request.body.field,
                         .limit = request.body.limit,
                         .query = request.body.query,
                         .registry = ConvertRegistry(request.body.registry)}},
        session.Access);
    return ConvertFilterValues<Response200>(response);
}
}  // namespace web_bff::views::api::v1::contracts::filter_values
