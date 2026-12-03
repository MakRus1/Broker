#include <components/service_charges.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/service_charges/registry/view.hpp>

namespace finance::views::api::v1::service_charges::registry {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.service_charges->ListServiceChargeRegistry(organization, request.body);
    return Response200{.invoices = std::move(result.invoices),
        .items = std::move(result.items),
        .next_cursor = std::move(result.next_cursor)};
}
}  // namespace finance::views::api::v1::service_charges::registry
