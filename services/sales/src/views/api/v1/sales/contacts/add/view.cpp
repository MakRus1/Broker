#include <components/contacts.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/contacts/add/view.hpp>

namespace sales::views::api::v1::sales::contacts::add {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    const auto result = deps.contacts->AddContact(organization, actor, request.body);
    return Response200{.card = result.card, .item = result.item};
}
}  // namespace sales::views::api::v1::sales::contacts::add
