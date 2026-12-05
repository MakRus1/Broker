#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/update/view.hpp>

namespace logistics::views::api::v1::transportations::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{.transportation = deps.transportations->UpdateTransportation(
                           caller.Organization(), caller.User(), request.body)};
}
}  // namespace logistics::views::api::v1::transportations::update
