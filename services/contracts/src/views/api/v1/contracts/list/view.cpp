#include <components/contract_registry.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/contracts/list/view.hpp>

namespace contracts::views::api::v1::contracts::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.registry->ListContracts(organization, request.body);

    return Response200{
        .items = std::move(result.items), .next_cursor = std::move(result.next_cursor)};
}
}  // namespace contracts::views::api::v1::contracts::list
