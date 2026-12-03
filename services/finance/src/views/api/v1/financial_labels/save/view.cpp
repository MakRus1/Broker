#include <components/financial_labels.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/financial_labels/save/view.hpp>

namespace finance::views::api::v1::financial_labels::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    return Response200{
        .label = deps.financial_labels->SaveFinancialLabel(organization, identity, request.body)};
}
}  // namespace finance::views::api::v1::financial_labels::save
