#include <components/contracts.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/contracts/history/view.hpp>

namespace contracts::views::api::v1::contracts::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.contracts->GetHistory(organization, request.body);

    return Response200{.items = std::move(result)};
}
}  // namespace contracts::views::api::v1::contracts::history
