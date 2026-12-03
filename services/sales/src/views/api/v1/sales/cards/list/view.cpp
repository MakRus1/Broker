#include <components/sales_registry.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/cards/list/view.hpp>

namespace sales::views::api::v1::sales::cards::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    const auto result = deps.registry->ListCards(organization, request.body);
    return Response200{.items = result.items, .next_cursor = result.next_cursor};
}
}  // namespace sales::views::api::v1::sales::cards::list
