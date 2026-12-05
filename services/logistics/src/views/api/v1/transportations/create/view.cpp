#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/create/view.hpp>

namespace logistics::views::api::v1::transportations::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto result = deps.transportations->CreateTransportation(
        caller.Organization(), caller.User(), request.body);
    return Response200{.transportation = std::move(result)};
}
}  // namespace logistics::views::api::v1::transportations::create
