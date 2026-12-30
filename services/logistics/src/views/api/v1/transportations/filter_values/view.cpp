#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/filter_values/view.hpp>

namespace logistics::views::api::v1::transportations::filter_values {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto result = deps.transportations->FilterValues(caller.Organization(), request.body);

    return Response200{.fields = std::move(result.fields),
        .next_after = std::move(result.next_after),
        .values = std::move(result.values)};
}
}  // namespace logistics::views::api::v1::transportations::filter_values
