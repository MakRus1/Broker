#include <components/service_charges.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/service_charges/list/view.hpp>

namespace finance::views::api::v1::service_charges::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    deps.service_charges->CheckScope(caller.AccessToken(), request.body.scope);

    auto result = deps.service_charges->ListServiceCharges(organization, request.body);
    return Response200{.invoices = std::move(result.invoices),
        .items = std::move(result.items),
        .next_after = std::move(result.next_after),
        .reporting = std::move(result.reporting),
        .summary = std::move(result.summary)};
}
}  // namespace finance::views::api::v1::service_charges::list
