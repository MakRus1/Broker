#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/history/view.hpp>

namespace transportations::views::api::v1::transportations::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    auto result = deps.transportations->GetTransportationHistory(organization, request.body);

    return Response200{.items = std::move(result.items)};
}
}  // namespace transportations::views::api::v1::transportations::history
