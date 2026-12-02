#include <components/contracts.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/contracts/history/view.hpp>

namespace contracts::views::api::v1::contracts::history {
Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    platform::auth::CheckPermission(context, permissions::CONTRACTS_READ);
    const auto& identity = platform::auth::GetIdentity(context);
    const auto organization = platform::auth::GetOrganization(identity);

    auto result = deps.contracts->GetHistory(organization, request.body);

    return Response200{.items = std::move(result)};
}
}  // namespace contracts::views::api::v1::contracts::history
