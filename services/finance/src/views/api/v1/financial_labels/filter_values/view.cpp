#include <components/financial_labels.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/financial_labels/filter_values/view.hpp>

namespace finance::views::api::v1::financial_labels::filter_values {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.financial_labels->GetFinancialLabelFilterValues(organization, request.body);
    return Response200{.fields = std::move(result.fields),
        .next_after = std::move(result.next_after),
        .values = std::move(result.values)};
}
}  // namespace finance::views::api::v1::financial_labels::filter_values
