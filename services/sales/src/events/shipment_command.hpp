#pragma once
#include <clients/logistics/client.hpp>
#include <clients/notifications/client.hpp>
#include <platform/outbox/component.hpp>

namespace sales {
using ShipmentCommand = clients::logistics::models::EnsureShipmentRequest;
inline constexpr platform::outbox::Task<ShipmentCommand> kCreateShipment{"shipments.create"};
inline constexpr platform::outbox::Task<clients::notifications::models::PublishedEvent>
    kPublishNotification{"notifications.publish"};
}  // namespace sales
