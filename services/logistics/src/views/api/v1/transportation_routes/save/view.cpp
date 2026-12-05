#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_routes/save/view.hpp>

namespace logistics::views::api::v1::transportation_routes::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{.transportation = deps.transportations->SaveSegment(caller.Organization(),
                           caller.User(), caller.AccessToken(), request.body)};
}
}  // namespace logistics::views::api::v1::transportation_routes::save
