#include <components/payments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/payments/list/view.hpp>

namespace finance::views::api::v1::payments::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.payments->ListPayments(organization, request.body);
    return Response200{
        .items = std::move(result.items), .next_cursor = std::move(result.next_cursor)};
}
}  // namespace finance::views::api::v1::payments::list
