#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/get/view.hpp>

namespace logistics::views::api::v1::transportations::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto transportation = deps.transportations->FindTransportation(
        caller.Organization(), request.body.transportation_id);
    return Response200{.transportation = std::move(transportation)};
}
}  // namespace logistics::views::api::v1::transportations::get
