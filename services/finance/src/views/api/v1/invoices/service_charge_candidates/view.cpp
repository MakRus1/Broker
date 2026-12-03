#include <components/invoices.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/invoices/service_charge_candidates/view.hpp>

namespace finance::views::api::v1::invoices::service_charge_candidates {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.invoices->ListServiceChargeCandidates(organization, request.body);
    return Response200{
        .items = std::move(result.items), .next_after = std::move(result.next_after)};
}
}  // namespace finance::views::api::v1::invoices::service_charge_candidates
