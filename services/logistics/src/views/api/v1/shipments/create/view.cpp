#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/create/view.hpp>

namespace logistics::views::api::v1::shipments::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response201{.shipment = deps.shipments->CreateShipment(caller.Organization(),
                           caller.User(), caller.AccessToken(), std::move(request.body))};
}
}  // namespace logistics::views::api::v1::shipments::create
