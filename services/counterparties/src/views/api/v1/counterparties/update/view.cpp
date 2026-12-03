#include <components/counterparties.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/update/view.hpp>

namespace counterparties::views::api::v1::counterparties::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    if (request.body.logist.has_value())
        deps.counterparties->ValidateLogist(
            organization, caller.AccessToken(), request.body.logist.value());

    auto result = deps.counterparties->UpdateCounterparty(organization, identity, request.body);

    return Response200{.counterparty = std::move(result)};
}
}  // namespace counterparties::views::api::v1::counterparties::update
