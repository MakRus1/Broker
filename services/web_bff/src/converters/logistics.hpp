#pragma once
#include <openapi/models.hpp>

// Строки реестров поставок и перевозок: запись Logistics как есть плюс подписи,
// которые BFF добавляет сам (клиент, номер поставки).
namespace web_bff::converters {
inline models::logistics::ShipmentRegistryRow ShipmentRow(models::logistics::Shipment value) {
    models::logistics::ShipmentRegistryRow row;
    row.cargo_description = std::move(value.cargo_description);
    row.carriage_terms = std::move(value.carriage_terms);
    row.customer_id = value.customer_id;
    row.delivery_address = std::move(value.delivery_address);
    row.delivery_city = std::move(value.delivery_city);
    row.delivery_country = std::move(value.delivery_country);
    row.id = value.id;
    row.incoterms = std::move(value.incoterms);
    row.loading = std::move(value.loading);
    row.logist = std::move(value.logist);
    row.number = std::move(value.number);
    row.recipient_id = value.recipient_id;
    row.reference = std::move(value.reference);
    row.revision = value.revision;
    row.route_segments = std::move(value.route_segments);
    row.shipment_date = value.shipment_date;
    row.status = std::move(value.status);
    return row;
}

inline models::logistics::TransportationRegistryRow TransportationRow(
    models::logistics::Transportation value) {
    models::logistics::TransportationRegistryRow row;
    row.carriage_terms = std::move(value.carriage_terms);
    row.container_iso_code = std::move(value.container_iso_code);
    row.container_number = std::move(value.container_number);
    row.container_ownership = value.container_ownership;
    row.container_type_code = std::move(value.container_type_code);
    row.hazardous = value.hazardous;
    row.id = value.id;
    row.incoterms = std::move(value.incoterms);
    row.item_id = value.item_id;
    row.loading = std::move(value.loading);
    row.revision = value.revision;
    row.route_segments = std::move(value.route_segments);
    row.shipment_id = value.shipment_id;
    row.type = value.type;
    return row;
}
}  // namespace web_bff::converters
