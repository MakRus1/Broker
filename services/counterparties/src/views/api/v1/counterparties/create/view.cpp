#include <components/counterparties.hpp>
#include <converters/counterparties.hpp>
#include <domain/counterparty.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/create/view.hpp>

namespace counterparties::views::api::v1::counterparties::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    const auto value = domain::NormalizeAndValidateCounterparty(converters::Convert(request.body));
    if (request.body.logist.has_value())
        deps.counterparties->ValidateLogist(
            organization, caller.AccessToken(), request.body.logist.value());

    auto result =
        deps.counterparties->CreateCounterparty(organization, identity, request.body, value);

    return Response201{.counterparty = std::move(result)};
}
}  // namespace counterparties::views::api::v1::counterparties::create
