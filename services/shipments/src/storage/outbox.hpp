#pragma once
#include <clients/notifications/client.hpp>
#include <converters/route_projection.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <platform/notifications/dispatcher.hpp>
#include <platform/outbox/component.hpp>
#include <string_view>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/boost_uuid4.hpp>

// События поставки в outbox: команды перевозкам, проекция маршрута и уведомления.
namespace shipments::storage::outbox {
namespace pg = userver::storages::postgres;

inline constexpr std::string_view kCreateTransportations = "transportations.create";
inline constexpr std::string_view kProjectShipmentRoute = "shipment.route.project";

inline void QueueRouteProjection(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::Shipment& shipment) {
    clients::transportations::models::ShipmentRouteProjection body{
        .customer_id = shipment.customer_id,
        .organization_id = organization,
        .revision = shipment.revision,
        .shipment_id = shipment.id};
    auto& segments = body.route_segments.emplace();
    segments.reserve(shipment.route_segments.size());
    for (const auto& segment : shipment.route_segments)
        segments.push_back(converters::ToRouteProjection(segment));

    platform::outbox::EnqueueLatest(transaction, kProjectShipmentRoute,
        userver::utils::ToString(organization) + ":" + userver::utils::ToString(shipment.id),
        userver::formats::json::ValueBuilder(body).ExtractValue());
}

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
}  // namespace shipments::storage::outbox
