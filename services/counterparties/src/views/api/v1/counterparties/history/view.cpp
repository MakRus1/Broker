#include <components/counterparties.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/history/view.hpp>

namespace counterparties::views::api::v1::counterparties::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.counterparties->GetCounterpartyHistory(organization, request.body);

    return Response200{.items = std::move(result)};
}
}  // namespace counterparties::views::api::v1::counterparties::history
