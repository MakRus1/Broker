#include <converters/registry.hpp>
#include <converters/transportations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/filter_values/view.hpp>

namespace web_bff::views::api::v1::transportations::filter_values {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::transportations::ApiV1TransportationsFilterValues;
    const auto response = deps.transportations.ApiV1TransportationsFilterValues(
        api::Request{.body = {.after = request.body.after,
                         .candidates = request.body.candidates,
                         .field = request.body.field,
                         .group = request.body.group,
                         .limit = request.body.limit,
                         .query = request.body.query,
                         .registry = ConvertRegistry(request.body.registry),
                         .scope = clients::transportations::models::ParseEnumScalar(
                             models::transportations::EnumValue(request.body.scope),
                             clients::transportations::models::FilterValuesScope{})}},
        session.Access);
    return ConvertFilterValues<Response200>(response);
}
}  // namespace web_bff::views::api::v1::transportations::filter_values
