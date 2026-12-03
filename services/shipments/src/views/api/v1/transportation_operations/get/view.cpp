#include <components/transportation_operations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_operations/get/view.hpp>

namespace shipments::views::api::v1::transportation_operations::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.operation = deps.transportation_operations->GetCreationOperation(
                           organization, request.body.operation_id)};
}
}  // namespace shipments::views::api::v1::transportation_operations::get
