#include <components/cards.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/cards/get/view.hpp>

namespace sales::views::api::v1::sales::cards::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    return Response200{.item = deps.cards->FindCard(organization, request.body.id)};
}
}  // namespace sales::views::api::v1::sales::cards::get
