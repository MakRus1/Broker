#include <platform/handler_error.hpp>
#include <views/api/v1/counterparties/lookup/view.hpp>

namespace counterparties::views::api::v1::counterparties::lookup {
Response View::Handle(Request&& request, const platform::auth::Caller& /*caller*/, Deps deps) {
    return Response200{.items = deps.dadata.Lookup(request.body.tax_id)};
}
}  // namespace counterparties::views::api::v1::counterparties::lookup
