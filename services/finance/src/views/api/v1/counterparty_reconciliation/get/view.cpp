#include <components/settlements.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/counterparty_reconciliation/get/view.hpp>

namespace finance::views::api::v1::counterparty_reconciliation::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.settlements->GetReconciliation(organization, request.body);
    return Response200{
        .operations = std::move(result.operations), .totals = std::move(result.totals)};
}
}  // namespace finance::views::api::v1::counterparty_reconciliation::get
