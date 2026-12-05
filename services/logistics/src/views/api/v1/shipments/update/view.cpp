#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/update/view.hpp>

namespace logistics::views::api::v1::shipments::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{.shipment = deps.shipments->UpdateShipment(caller.Organization(),
                           caller.User(), caller.AccessToken(), std::move(request.body))};
}
}  // namespace logistics::views::api::v1::shipments::update
