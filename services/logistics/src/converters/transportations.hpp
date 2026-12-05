#pragma once
#include <converters/route_details.hpp>
#include <domain/route_execution.hpp>
#include <models/pg/transportation_raw.hpp>
#include <openapi/models.hpp>
#include <vector>

namespace logistics::converters {
inline std::optional<std::string> ConvertOwnership(
    const std::optional<models::ContainerOwnership>& value) {
    if (!value.has_value())
        return std::nullopt;
    return std::string{models::EnumValue(value.value())};
}

inline models::Transportation Convert(const models::pg::TransportationRaw& row) {
    models::Transportation result;
    result.container_number = row.ContainerNumber;
    result.container_iso_code = row.ContainerIsoCode;
    result.id = row.Id;
    result.revision = row.Revision;
    result.shipment_id = row.ShipmentId;
    if (row.ItemId.has_value())
        result.item_id = row.ItemId.value();
    result.container_type_code = row.ContainerType;
    if (row.Ownership.has_value())
        result.container_ownership =
            models::ParseEnumScalar(row.Ownership.value(), models::ContainerOwnership{});
    result.type = models::ParseEnumScalar(row.Type, models::TransportationType{});
    result.hazardous = row.Hazardous;
    result.incoterms = row.Incoterms;
    result.carriage_terms = row.CarriageTerms;
    result.loading = row.Loading;
    result.route_segments.reserve(row.RouteSegments.size());
    for (const auto& segment : row.RouteSegments)
        result.route_segments.push_back(
            domain::route_execution::FromStored(Convert(segment.Segment), segment.Execution));
    return result;
}

inline std::vector<models::Transportation> Convert(
    const std::vector<models::pg::TransportationRaw>& rows) {
    std::vector<models::Transportation> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(Convert(row));
    return result;
}

}  // namespace logistics::converters
