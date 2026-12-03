#include <components/transportation_operations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_operations/create/view.hpp>

namespace shipments::views::api::v1::transportation_operations::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    return Response202{
        .operation = deps.transportation_operations->RequestTransportations(actor, request.body)};
}
}  // namespace shipments::views::api::v1::transportation_operations::create
