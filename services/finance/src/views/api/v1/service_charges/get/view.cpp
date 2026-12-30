#include <components/service_charges.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/service_charges/get/view.hpp>

namespace finance::views::api::v1::service_charges::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    const auto charge = deps.service_charges->FindServiceCharge(organization, request.body);
    const models::ServiceChargeScope scope{
        .shipment_id = charge.shipment_id, .transportation_id = charge.transportation_id};

    deps.service_charges->CheckScope(caller.AccessToken(), scope);

    return Response200{.charge = charge};
}
}  // namespace finance::views::api::v1::service_charges::get
