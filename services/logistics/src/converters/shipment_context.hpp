#pragma once
#include <converters/shipments.hpp>
#include <models/pg/shipment_raw.hpp>
#include <models/shipment_context.hpp>

namespace logistics::converters {
inline models::ShipmentContext ToShipmentContext(const models::pg::ShipmentRaw& shipment) {
    models::ShipmentContext context{.shipment_id = shipment.Id,
        .revision = shipment.Revision,
        .route_segments = {},
        .incoterms = shipment.Incoterms,
        .carriage_terms = shipment.CarriageTerms,
        .loading = shipment.Loading};
    context.route_segments.reserve(shipment.RouteSegments.size());
    for (const auto& segment : shipment.RouteSegments)
        context.route_segments.push_back(Convert(segment));
    return context;
}
}  // namespace logistics::converters
