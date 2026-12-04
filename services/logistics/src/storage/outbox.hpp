#pragma once
#include <clients/notifications/client.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <platform/notifications/dispatcher.hpp>
#include <platform/outbox/component.hpp>
#include <string_view>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/boost_uuid4.hpp>

// Уведомления о поставке через outbox.
namespace logistics::storage::outbox {
namespace pg = userver::storages::postgres;

inline void QueueRouteChanged(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const models::Shipment& before,
    const models::Shipment& after) {
    namespace json = userver::formats::json;
    if (json::ValueBuilder(before.route_segments).ExtractValue() ==
        json::ValueBuilder(after.route_segments).ExtractValue())
        return;
    const clients::notifications::models::ShipmentNotificationPayload payload{
        .actor_subject = actor.Subject,
        .recipient_issuer = actor.Issuer,
        .recipient_subject = after.logist.value_or(std::nullopt),
        .revision = after.revision,
        .shipment_id = after.id,
        .shipment_number = after.number};
    const auto id = userver::utils::ToString(organization) + ":" +
        userver::utils::ToString(after.id) + ":" + std::to_string(after.revision);
    const clients::notifications::models::PublishedEvent event{
        .value = clients::notifications::models::ShipmentRouteChanged{
            .id = id, .organization_id = organization, .payload = payload}};
    platform::outbox::Enqueue(transaction, platform::notifications::kPublishEventTopic, id,
        json::ValueBuilder(event).ExtractValue());
}

inline void QueueShipmentCreated(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const platform::auth::Identity& actor,
    const models::Shipment& shipment) {
    const auto id = userver::utils::ToString(organization) +
        ":created:" + userver::utils::ToString(shipment.id);
    const clients::notifications::models::PublishedEvent event{
        .value = clients::notifications::models::ShipmentCreated{.id = id,
            .organization_id = organization,
            .payload = {.actor_subject = actor.Subject,
                .recipient_issuer = actor.Issuer,
                .recipient_subject = shipment.logist.value_or(std::nullopt),
                .revision = shipment.revision,
                .shipment_id = shipment.id,
                .shipment_number = shipment.number}}};
    platform::outbox::Enqueue(transaction, platform::notifications::kPublishEventTopic, id,
        userver::formats::json::ValueBuilder(event).ExtractValue());
}
}  // namespace logistics::storage::outbox
