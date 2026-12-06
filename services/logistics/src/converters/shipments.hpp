#pragma once
#include <algorithm>
#include <converters/route_details.hpp>
#include <map>
#include <models/container_totals.hpp>
#include <models/pg/shipment_data.hpp>
#include <models/pg/shipment_item.hpp>
#include <models/pg/shipment_raw.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/result_set.hpp>
#include <vector>

namespace logistics::converters {
inline models::pg::ShipmentData ConvertData(const models::pg::ShipmentRaw& row) {
    return {.Number = row.Number,
        .CustomerId = row.CustomerId,
        .Reference = row.Reference,
        .CustomerBookingNumber = row.CustomerBookingNumber,
        .ShipmentDate = row.ShipmentDate,
        .RecipientId = row.RecipientId,
        .Logist = row.Logist,
        .CargoDescription = row.CargoDescription,
        .Status = row.Status,
        .Incoterms = row.Incoterms,
        .CarriageTerms = row.CarriageTerms,
        .Loading = row.Loading,
        .DeliveryCity = row.DeliveryCity,
        .DeliveryCountry = row.DeliveryCountry,
        .DeliveryAddress = row.DeliveryAddress,
        .RouteSegments = row.RouteSegments};
}

inline models::Shipment Convert(const models::pg::ShipmentRaw& row) {
    models::Shipment result;
    result.id = row.Id;
    result.revision = row.Revision;
    result.number = row.Number;
    result.customer_id = row.CustomerId;
    result.reference = row.Reference;
    result.customer_booking_number.emplace(row.CustomerBookingNumber);
    result.shipment_date = row.ShipmentDate;
    result.logist.emplace(row.Logist);
    result.cargo_description.emplace(row.CargoDescription);
    result.status = row.Status;
    result.incoterms.emplace(row.Incoterms);
    result.carriage_terms.emplace(row.CarriageTerms);
    result.loading.emplace(row.Loading);
    result.delivery_city.emplace(row.DeliveryCity);
    result.delivery_country.emplace(row.DeliveryCountry);
    result.delivery_address.emplace(row.DeliveryAddress);
    for (const auto& segment : row.RouteSegments)
        result.route_segments.push_back(Convert(segment));
    if (row.RecipientId.has_value())
        result.recipient_id = row.RecipientId.value();
    else
        result.recipient_id.emplace(std::nullopt);
    return result;
}

inline models::ShipmentItem Convert(const models::pg::ShipmentItem& row) {
    models::ShipmentItem result;
    result.id = row.Id;
    result.revision = row.Revision;
    result.shipment_id = row.ShipmentId;
    result.container_type_code = row.ContainerType;
    result.container_ownership =
        models::ParseEnumScalar(row.Ownership, models::ContainerOwnership{});
    result.planned_quantity = row.Planned;
    return result;
}

inline models::ContainerPlanItem Convert(
    const models::pg::ShipmentItem& row, const ContainerTotals& totals) {
    models::ContainerPlanItem result;
    result.id = row.Id;
    result.revision = row.Revision;
    result.shipment_id = row.ShipmentId;
    result.container_type_code = row.ContainerType;
    result.container_ownership =
        models::ParseEnumScalar(row.Ownership, models::ContainerOwnership{});
    result.planned_quantity = row.Planned;
    result.created_quantity = totals.Created;
    result.available_quantity = std::max<std::int64_t>(0, row.Planned - totals.Created);
    result.excess_quantity = std::max<std::int64_t>(0, totals.Created - row.Planned);
    return result;
}

inline std::vector<models::Shipment> Convert(const userver::storages::postgres::ResultSet& rows) {
    std::vector<models::Shipment> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<models::pg::ShipmentRaw>())
        result.push_back(Convert(row));
    return result;
}

}  // namespace logistics::converters
