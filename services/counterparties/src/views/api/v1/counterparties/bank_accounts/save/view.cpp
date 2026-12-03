#include <components/bank_accounts.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/bank_accounts/save/view.hpp>

namespace counterparties::views::api::v1::counterparties::bank_accounts::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    auto result = deps.bank_accounts->SaveBankAccount(organization, identity, request.body);

    return Response200{.account = std::move(result)};
}
}  // namespace counterparties::views::api::v1::counterparties::bank_accounts::save
