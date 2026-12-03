#include <components/payments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/payments/payment_candidates/view.hpp>

namespace finance::views::api::v1::payments::payment_candidates {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.payments->ListPaymentCandidates(organization, request.body);
    return Response200{
        .items = std::move(result.items), .next_after = std::move(result.next_after)};
}
}  // namespace finance::views::api::v1::payments::payment_candidates
