#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <utility>
#include <views/api/internal/v1/shipments/ensure_created/view.hpp>

namespace logistics::views::api::internal::v1::shipments::ensure_created {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& command = request.body;
    const auto organization = command.organization_id;
    const auto& sender = caller.User();
    if (sender.Issuer != command.actor_issuer)
        throw platform::ApiError<400>{"invalid_actor", "Некорректный провайдер пользователя"};
    auto actor = sender;
    actor.Subject = command.actor_subject;
    actor.Issuer = command.actor_issuer;
    const ShipmentSource source{.Producer = sender.ClientId,
        .Type = command.source.type,
        .Id = command.source.id,
        .ManualIdempotencyKey = std::nullopt};
    return Response200{
        .shipment = deps.shipments->EnsureCreated(organization, actor, source, command)};
}
}  // namespace logistics::views::api::internal::v1::shipments::ensure_created
