#pragma once
#include <configs/keys.hpp>
#include <cstdint>
#include <models/pg/shipment_data.hpp>
#include <models/pg/shipment_dictionary_value.hpp>
#include <models/pg/shipment_raw.hpp>
#include <openapi/models.hpp>
#include <platform/handler_error.hpp>

namespace shipments::domain {
models::pg::ShipmentData CreateShipmentCard(
    const models::CreateShipmentRequest& request, const configs::ShipmentSettings& settings);
models::pg::ShipmentData UpdateShipmentCard(
    const models::UpdateShipmentRequest& request, const models::pg::ShipmentRaw& previous);
void ValidateCard(const models::pg::ShipmentData& card, const configs::ShipmentSettings& settings,
    const std::vector<models::pg::ShipmentDictionaryValue>& dictionaries,
    const models::pg::ShipmentRaw* previous = nullptr);

// Ожидаемая редакция совпадает с текущей, иначе 409 revision_conflict.
inline void CheckRevision(std::int64_t actual, std::int64_t expected) {
    if (actual != expected)
        throw platform::ApiError<409>{
            "revision_conflict", "Объект изменен; перечитайте актуальную редакцию"};
}

std::vector<boost::uuids::uuid> ChangedRouteSegments(
    const std::vector<models::ShipmentRouteSegment>& previous,
    const std::vector<models::ShipmentRouteSegment>& next);
}  // namespace shipments::domain
