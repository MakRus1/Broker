#include <components/invoices.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/invoices/list/view.hpp>

namespace finance::views::api::v1::invoices::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.invoices->ListInvoices(organization, request.body);
    return Response200{
        .items = std::move(result.items), .next_cursor = std::move(result.next_cursor)};
}
}  // namespace finance::views::api::v1::invoices::list
