#include <components/counterparty_registry.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparties/filter_values/view.hpp>

namespace counterparties::views::api::v1::counterparties::filter_values {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.registry->GetCounterpartyFilterValues(organization, request.body);

    return Response200{.fields = std::move(result.fields),
        .next_after = std::move(result.next_after),
        .values = std::move(result.values)};
}
}  // namespace counterparties::views::api::v1::counterparties::filter_values
