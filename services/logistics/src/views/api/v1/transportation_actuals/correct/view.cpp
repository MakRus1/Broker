#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_actuals/correct/view.hpp>

namespace logistics::views::api::v1::transportation_actuals::correct {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{.transportation = deps.transportations->CorrectActual(
                           caller.Organization(), caller.User(), request.body)};
}
}  // namespace logistics::views::api::v1::transportation_actuals::correct
