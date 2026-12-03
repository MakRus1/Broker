#include <components/settlements.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparty_settlements/get/view.hpp>

namespace finance::views::api::v1::counterparty_settlements::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.settlements->GetBalances(organization, request.body);
    return Response200{.totals = std::move(result.totals)};
}
}  // namespace finance::views::api::v1::counterparty_settlements::get
