#include <components/bank_accounts.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/bank_accounts/list/view.hpp>

namespace counterparties::views::api::v1::counterparties::bank_accounts::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.bank_accounts->ListBankAccounts(organization, request.body);

    return Response200{.items = std::move(result)};
}
}  // namespace counterparties::views::api::v1::counterparties::bank_accounts::list
