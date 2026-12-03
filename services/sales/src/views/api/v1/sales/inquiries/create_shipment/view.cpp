#include <components/inquiries.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/create_shipment/view.hpp>

namespace sales::views::api::v1::sales::inquiries::create_shipment {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();
    const auto before = deps.inquiries->FindInquiry(organization, request.body.id);
    if (before.shipment_id || before.converting)
        return Response200{.item = before};

    const auto& token = caller.AccessToken();
    const auto creation = deps.inquiries->PrepareShipmentCreation(organization, token, before);

    return Response200{
        .item = deps.inquiries->StartShipmentCreation(organization, actor, request.body, creation)};
}

}  // namespace sales::views::api::v1::sales::inquiries::create_shipment
