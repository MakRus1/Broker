#include <components/contracts.hpp>
#include <domain/contract.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/contracts/save/view.hpp>

namespace contracts::views::api::v1::contracts::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    auto body = request.body;
    domain::NormalizeAndValidateContract(body);
    deps.contracts->ValidateContractParties(caller.AccessToken(), body);

    auto result = deps.contracts->SaveContract(organization, identity, body);

    return Response200{.contract = std::move(result)};
}
}  // namespace contracts::views::api::v1::contracts::save
