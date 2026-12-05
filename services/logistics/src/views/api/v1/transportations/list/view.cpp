#include <components/transportation_registry.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/list/view.hpp>

namespace logistics::views::api::v1::transportations::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto result =
        deps.transportation_registry->ListTransportations(caller.Organization(), request.body);
    return Response200{
        .items = std::move(result.items), .next_cursor = std::move(result.next_cursor)};
}
}  // namespace logistics::views::api::v1::transportations::list
