#include <components/contracts.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/contracts/get/view.hpp>

namespace contracts::views::api::v1::contracts::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.contracts->FindContract(organization, request.body.id);

    return Response200{.contract = std::move(result)};
}
}  // namespace contracts::views::api::v1::contracts::get
