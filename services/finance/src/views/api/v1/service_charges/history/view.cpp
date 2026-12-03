#include <components/financial_history.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/service_charges/history/view.hpp>

namespace finance::views::api::v1::service_charges::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    const auto value = deps.history->GetHistory(organization, request.body,
        models::FinancialHistorySource::ServiceCharge,
        caller.HasPermission(permissions::FINANCE_READ_INVOICES));
    return Response200{.items = value.items};
}
}  // namespace finance::views::api::v1::service_charges::history
