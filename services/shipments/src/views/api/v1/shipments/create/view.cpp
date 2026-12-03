#include <components/shipments.hpp>
#include <converters/json.hpp>
#include <platform/auth/identity.hpp>
#include <platform/text.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <utility>
#include <views/api/v1/shipments/create/view.hpp>

namespace shipments::views::api::v1::shipments::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) try {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();
    const auto& access_token = caller.AccessToken();

    auto& body = request.body;
    const auto source = ShipmentSource::Manual(body.idempotency_key);
    const auto document = converters::Document(body);
    if (auto replay =
            deps.shipments->FindManualShipmentReplay(organization, body, source, document);
        replay.has_value())
        return Response201{.shipment = std::move(replay.value())};

    const auto logist = body.logist.has_value()
        ? platform::TrimToOptional(body.logist.value())
        : deps.shipments->GetCustomerLogist(access_token, body.customer_id);
    deps.shipments->ValidateLogist(organization, access_token, logist);

    if (body.route_segments.has_value())
        deps.shipment_routes->ResolveRoute(access_token, body.route_segments.value(), {});
    body.logist = logist;

    return Response201{.shipment = deps.shipments->CreateShipmentFromSource(
                           organization, actor, body, source, document)};
} catch (const userver::storages::postgres::UniqueViolation&) {

    throw platform::ApiError<409>{"number_exists", "Номер поставки уже занят"};
}
}  // namespace shipments::views::api::v1::shipments::create
