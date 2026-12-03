#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/container_fact/view.hpp>

namespace transportations::views::api::v1::transportations::container_fact {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.transportations->GetContainerFacts(organization, request.body);

    return Response200{
        .groups = std::move(result.groups), .operations = std::move(result.operations)};
}
}  // namespace transportations::views::api::v1::transportations::container_fact
