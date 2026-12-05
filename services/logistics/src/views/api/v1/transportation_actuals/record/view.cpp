#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_actuals/record/view.hpp>

namespace logistics::views::api::v1::transportation_actuals::record {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{.transportation = deps.transportations->RecordActual(
                           caller.Organization(), caller.User(), request.body)};
}
}  // namespace logistics::views::api::v1::transportation_actuals::record
