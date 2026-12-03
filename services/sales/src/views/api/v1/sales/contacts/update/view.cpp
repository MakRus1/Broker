#include <components/contacts.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/contacts/update/view.hpp>

namespace sales::views::api::v1::sales::contacts::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    return Response200{.item = deps.contacts->UpdateContact(organization, actor, request.body)};
}
}  // namespace sales::views::api::v1::sales::contacts::update
