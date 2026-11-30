#pragma once
#include <clients/transportations/client.hpp>
#include <converters/registry.hpp>
#include <converters/transportation_shared_route.hpp>
#include <openapi/models.hpp>
#include <stdexcept>

namespace web_bff::converters {

inline models::transportations::InternationalRoadDetails Convert(
    const clients::transportations::models::InternationalRoadDetails& value) {
    return {.cmr_number = value.cmr_number,
        .cmr_received_date = value.cmr_received_date,
        .customs_arrival_date = value.customs_arrival_date,
        .customs_departure_date = value.customs_departure_date,
        .customs_terminal_id = value.customs_terminal_id,
        .departure_date = value.departure_date,
        .loading_address = value.loading_address,
        .loading_terminal_id = value.loading_terminal_id,
        .planned_border_crossings = value.planned_border_crossings,
        .planned_loading_date = value.planned_loading_date,
        .planned_unloading_date = value.planned_unloading_date,
        .trailer_number = value.trailer_number,
        .unloading_address = value.unloading_address,
        .unloading_date = value.unloading_date,
        .unloading_terminal_id = value.unloading_terminal_id,
        .vehicle_number = value.vehicle_number};
}

inline clients::transportations::models::InternationalRoadDetails Convert(
    const models::transportations::InternationalRoadDetails& value) {
    return {.cmr_number = value.cmr_number,
        .cmr_received_date = value.cmr_received_date,
        .customs_arrival_date = value.customs_arrival_date,
        .customs_departure_date = value.customs_departure_date,
        .customs_terminal_id = value.customs_terminal_id,
        .departure_date = value.departure_date,
        .loading_address = value.loading_address,
        .loading_terminal_id = value.loading_terminal_id,
        .planned_border_crossings = value.planned_border_crossings,
        .planned_loading_date = value.planned_loading_date,
        .planned_unloading_date = value.planned_unloading_date,
        .trailer_number = value.trailer_number,
        .unloading_address = value.unloading_address,
        .unloading_date = value.unloading_date,
        .unloading_terminal_id = value.unloading_terminal_id,
        .vehicle_number = value.vehicle_number};
}

inline models::transportations::PickupDetails Convert(
    const clients::transportations::models::PickupDetails& value) {
    return {.delivery_address = value.delivery_address,
        .delivery_city = value.delivery_city,
        .delivery_country = value.delivery_country,
        .delivery_date = value.delivery_date,
        .driver = value.driver,
        .pickup_date = value.pickup_date,
        .planned_delivery_date = value.planned_delivery_date,
        .planned_pickup_date = value.planned_pickup_date,
        .ttn_date = value.ttn_date,
        .vehicle_number = value.vehicle_number};
}

inline clients::transportations::models::PickupDetails Convert(
    const models::transportations::PickupDetails& value) {
    return {.delivery_address = value.delivery_address,
        .delivery_city = value.delivery_city,
        .delivery_country = value.delivery_country,
        .delivery_date = value.delivery_date,
        .driver = value.driver,
        .pickup_date = value.pickup_date,
        .planned_delivery_date = value.planned_delivery_date,
        .planned_pickup_date = value.planned_pickup_date,
        .ttn_date = value.ttn_date,
        .vehicle_number = value.vehicle_number};
}

inline models::transportations::RailwayStation Convert(
    const clients::transportations::models::RailwayStation& value) {
    return {.country_code = value.country_code,
        .esr_code = value.esr_code,
        .esr_source = value.esr_source,
        .id = value.id,
        .name = value.name,
        .uic_code = value.uic_code};
}

inline clients::transportations::models::RailwayStation Convert(
    const models::transportations::RailwayStation& value) {
    return {.country_code = value.country_code,
        .esr_code = value.esr_code,
        .esr_source = value.esr_source,
        .id = value.id,
        .name = value.name,
        .uic_code = value.uic_code};
}

inline models::transportations::RailDetails Convert(
    const clients::transportations::models::RailDetails& value) {
    models::transportations::RailDetails result;
    if (value.origin_station.has_value())
        result.origin_station = Convert(value.origin_station.value());
    if (value.destination_station.has_value())
        result.destination_station = Convert(value.destination_station.value());
    result.etd = value.etd;
    result.eta = value.eta;
    result.departure_date = value.departure_date;
    result.arrival_date = value.arrival_date;
    result.unloading_date = value.unloading_date;
    return result;
}

inline clients::transportations::models::RailDetails Convert(
    const models::transportations::RailDetails& value) {
    clients::transportations::models::RailDetails result;
    if (value.origin_station.has_value())
        result.origin_station = Convert(value.origin_station.value());
    if (value.destination_station.has_value())
        result.destination_station = Convert(value.destination_station.value());
    result.etd = value.etd;
    result.eta = value.eta;
    result.departure_date = value.departure_date;
    result.arrival_date = value.arrival_date;
    result.unloading_date = value.unloading_date;
    return result;
}

inline models::transportations::TransportationType Convert(
    clients::transportations::models::TransportationType value) {
    switch (value) {
    case clients::transportations::models::TransportationType::Consolidated:
        return models::transportations::TransportationType::Consolidated;
    case clients::transportations::models::TransportationType::Container:
        return models::transportations::TransportationType::Container;
    case clients::transportations::models::TransportationType::Air:
        return models::transportations::TransportationType::Air;
    case clients::transportations::models::TransportationType::Oversized:
        return models::transportations::TransportationType::Oversized;
    case clients::transportations::models::TransportationType::Rail:
        return models::transportations::TransportationType::Rail;
    case clients::transportations::models::TransportationType::Vessel:
        return models::transportations::TransportationType::Vessel;
    }
    throw std::invalid_argument("Неизвестное значение перечисления");
}

inline clients::transportations::models::TransportationType Convert(
    models::transportations::TransportationType value) {
    switch (value) {
    case models::transportations::TransportationType::Consolidated:
        return clients::transportations::models::TransportationType::Consolidated;
    case models::transportations::TransportationType::Container:
        return clients::transportations::models::TransportationType::Container;
    case models::transportations::TransportationType::Air:
        return clients::transportations::models::TransportationType::Air;
    case models::transportations::TransportationType::Oversized:
        return clients::transportations::models::TransportationType::Oversized;
    case models::transportations::TransportationType::Rail:
        return clients::transportations::models::TransportationType::Rail;
    case models::transportations::TransportationType::Vessel:
        return clients::transportations::models::TransportationType::Vessel;
    }
    throw std::invalid_argument("Неизвестное значение перечисления");
}

inline clients::transportations::models::ContainerOwnership Convert(
    models::transportations::ContainerOwnership value) {
    switch (value) {
    case models::transportations::ContainerOwnership::SOC:
        return clients::transportations::models::ContainerOwnership::SOC;
    case models::transportations::ContainerOwnership::COC:
        return clients::transportations::models::ContainerOwnership::COC;
    }
    throw std::invalid_argument("Неизвестное значение перечисления");
}

inline models::transportations::ContainerOwnership Convert(
    clients::transportations::models::ContainerOwnership value) {
    switch (value) {
    case clients::transportations::models::ContainerOwnership::SOC:
        return models::transportations::ContainerOwnership::SOC;
    case clients::transportations::models::ContainerOwnership::COC:
        return models::transportations::ContainerOwnership::COC;
    }
    throw std::invalid_argument("Неизвестное значение перечисления клиента");
}

inline models::transportations::TransportMode Convert(
    clients::transportations::models::TransportMode value) {
    switch (value) {
    case clients::transportations::models::TransportMode::Road:
        return models::transportations::TransportMode::Road;
    case clients::transportations::models::TransportMode::Rail:
        return models::transportations::TransportMode::Rail;
    case clients::transportations::models::TransportMode::InternationalRail:
        return models::transportations::TransportMode::InternationalRail;
    case clients::transportations::models::TransportMode::InternationalRoad:
        return models::transportations::TransportMode::InternationalRoad;
    case clients::transportations::models::TransportMode::Pickup:
        return models::transportations::TransportMode::Pickup;
    case clients::transportations::models::TransportMode::Air:
        return models::transportations::TransportMode::Air;
    case clients::transportations::models::TransportMode::Sea:
        return models::transportations::TransportMode::Sea;
    }
    throw std::invalid_argument("Неизвестное значение перечисления клиента");
}

inline models::transportations::RouteSegmentOrigin Convert(
    const clients::transportations::models::RouteSegmentOrigin& value) {
    models::transportations::RouteSegmentOrigin result;
    result.country_code = value.country_code;
    result.name = value.name;
    return result;
}

inline models::transportations::RouteSegmentDestination Convert(
    const clients::transportations::models::RouteSegmentDestination& value) {
    models::transportations::RouteSegmentDestination result;
    result.country_code = value.country_code;
    result.name = value.name;
    return result;
}

inline models::transportations::RoutePlan Convert(
    const clients::transportations::models::RoutePlan& value) {
    return {.arrival_date = value.arrival_date,
        .departure_date = value.departure_date,
        .destination_address = value.destination_address,
        .destination_country = value.destination_country,
        .destination_name = value.destination_name,
        .origin_address = value.origin_address,
        .origin_country = value.origin_country,
        .origin_name = value.origin_name};
}

inline models::transportations::RouteSegment Convert(
    const clients::transportations::models::RouteSegment& value) {
    models::transportations::RouteSegment result;
    result.inherited = value.inherited;
    if (value.plan)
        result.plan = Convert(*value.plan);
    if (value.sea.has_value())
        result.sea = Convert(value.sea.value());
    if (value.air.has_value())
        result.air = Convert(value.air.value());
    result.sea_unloading_date = value.sea_unloading_date;
    result.actual_arrival_at = value.actual_arrival_at;
    result.actual_departure_at = value.actual_departure_at;
    result.contractor_id = value.contractor_id;
    if (value.destination.has_value())
        result.destination = Convert(value.destination.value());
    result.id = value.id;
    result.mode = Convert(value.mode);
    if (value.origin.has_value())
        result.origin = Convert(value.origin.value());
    result.planned_arrival_at = value.planned_arrival_at;
    result.planned_departure_at = value.planned_departure_at;
    if (value.rail.has_value())
        result.rail = Convert(value.rail.value());
    if (value.international_road.has_value())
        result.international_road = Convert(value.international_road.value());
    if (value.pickup.has_value())
        result.pickup = Convert(value.pickup.value());
    return result;
}

inline models::transportations::Transportation Convert(
    const clients::transportations::models::Transportation& value) {
    models::transportations::Transportation result;
    if (value.container_ownership.has_value())
        result.container_ownership = Convert(value.container_ownership.value());
    result.container_type_code = value.container_type_code;
    result.container_iso_code = value.container_iso_code;
    result.id = value.id;
    result.item_id = value.item_id;
    result.type = Convert(value.type);
    result.hazardous = value.hazardous;
    result.incoterms = value.incoterms;
    result.loading = value.loading;
    result.carriage_terms = value.carriage_terms;
    result.route_segments.reserve(value.route_segments.size());
    for (const auto& item : value.route_segments)
        result.route_segments.push_back(Convert(item));
    result.container_number = value.container_number;
    result.operation_id = value.operation_id;
    result.revision = value.revision;
    result.shipment_id = value.shipment_id;
    return result;
}

inline clients::transportations::ApiV1TransportationsGet::RequestBody Convert(
    const models::transportations::GetTransportationRequest& value) {
    return {.transportation_id = value.transportation_id};
}

inline clients::transportations::ApiV1TransportationsList::RequestBody Convert(
    const models::transportations::ListTransportationsRequest& value) {
    auto result =
        clients::transportations::ApiV1TransportationsList::RequestBody{.after = value.after,
            .cursor = value.cursor.has_value()
                ? std::optional{clients::transportations::models::RegistryCursor{
                      .id = value.cursor.value().id,
                      .scope = value.cursor.value().scope,
                      .value = value.cursor.value().value}}
                : std::nullopt,
            .descending = value.descending,
            .filters = ConvertRegistryFilters<clients::transportations::models::RegistryFilter>(
                value.filters),
            .limit = value.limit,
            .sort = value.sort};
    if (value.route_filters.has_value()) {
        result.route_filters.emplace();
        for (const auto& group : value.route_filters.value()) {
            clients::transportations::models::RouteFilterGroup converted;
            converted.filters =
                ConvertRegistryFilters<clients::transportations::models::RegistryFilter>(
                    std::optional{group.filters})
                    .value();
            result.route_filters.value().push_back(std::move(converted));
        }
    }
    return result;
}

inline clients::transportations::models::TransportMode Convert(
    models::transportations::TransportMode value) {
    using Target = clients::transportations::models::TransportMode;
    switch (value) {
    case models::transportations::TransportMode::Road:
        return Target::Road;
    case models::transportations::TransportMode::Rail:
        return Target::Rail;
    case models::transportations::TransportMode::InternationalRail:
        return Target::InternationalRail;
    case models::transportations::TransportMode::InternationalRoad:
        return Target::InternationalRoad;
    case models::transportations::TransportMode::Pickup:
        return Target::Pickup;
    case models::transportations::TransportMode::Air:
        return Target::Air;
    case models::transportations::TransportMode::Sea:
        return Target::Sea;
    }
    throw std::invalid_argument("Неизвестный вид транспорта");
}

inline clients::transportations::models::EventKind Convert(
    models::transportations::EventKind value) {
    using Target = clients::transportations::models::EventKind;
    switch (value) {
    case models::transportations::EventKind::Departure:
        return Target::Departure;
    case models::transportations::EventKind::Arrival:
        return Target::Arrival;
    }
    throw std::invalid_argument("Неизвестный вид события");
}

inline models::transportations::EventKind Convert(
    clients::transportations::models::EventKind value) {
    switch (value) {
    case clients::transportations::models::EventKind::Departure:
        return models::transportations::EventKind::Departure;
    case clients::transportations::models::EventKind::Arrival:
        return models::transportations::EventKind::Arrival;
    }
    throw std::invalid_argument("Неизвестный вид события");
}

inline clients::transportations::models::SetRouteSegmentsItem Convert(
    const models::transportations::SetRouteSegmentsItem& value) {
    clients::transportations::models::SetRouteSegmentsItem result{
        .contractor_id = value.contractor_id,
        .id = value.id,
        .mode = Convert(value.mode),
        .planned_arrival_at = value.planned_arrival_at,
        .planned_departure_at = value.planned_departure_at};
    result.sea_unloading_date = value.sea_unloading_date;
    if (value.origin.has_value())
        result.origin = clients::transportations::models::SetRouteSegmentsItemOrigin{
            .country_code = value.origin.value().country_code, .name = value.origin.value().name};
    if (value.destination.has_value())
        result.destination = clients::transportations::models::SetRouteSegmentsItemDestination{
            .country_code = value.destination.value().country_code,
            .name = value.destination.value().name};
    if (value.rail.has_value())
        result.rail = Convert(value.rail.value());
    if (value.international_road.has_value())
        result.international_road = Convert(value.international_road.value());
    if (value.pickup.has_value())
        result.pickup = Convert(value.pickup.value());
    return result;
}

inline clients::transportations::ApiV1TransportationRoutesSet::RequestBody Convert(
    const models::transportations::SetRouteRequest& value) {
    clients::transportations::ApiV1TransportationRoutesSet::RequestBody result;
    result.expected_revision = value.expected_revision;
    result.transportation_id = value.transportation_id;
    result.route_segments.reserve(value.route_segments.size());
    for (const auto& route_segment : value.route_segments)
        result.route_segments.push_back(Convert(route_segment));
    return result;
}

inline clients::transportations::ApiV1TransportationActualsRecord::RequestBody Convert(
    const models::transportations::RecordActualRequest& value) {
    return {.event_kind = Convert(value.event_kind),
        .expected_revision = value.expected_revision,
        .occurred_at = value.occurred_at,
        .route_segment_id = value.route_segment_id,
        .transportation_id = value.transportation_id};
}

inline clients::transportations::ApiV1TransportationActualsCorrect::RequestBody Convert(
    const models::transportations::CorrectActualRequest& value) {
    return {.event_kind = Convert(value.event_kind),
        .expected_revision = value.expected_revision,
        .occurred_at = value.occurred_at,
        .reason = value.reason,
        .route_segment_id = value.route_segment_id,
        .transportation_id = value.transportation_id};
}

inline clients::transportations::ApiV1TransportationsHistory::RequestBody Convert(
    const models::transportations::ListHistoryRequest& value) {
    return {
        .before = value.before, .limit = value.limit, .transportation_id = value.transportation_id};
}

inline models::transportations::TransportationCard Convert(
    const clients::transportations::models::TransportationCard& value) {
    models::transportations::TransportationCard result;
    result.type = Convert(value.type);
    result.hazardous = value.hazardous;
    result.container_type_code = value.container_type_code;
    result.container_iso_code = value.container_iso_code;
    if (value.container_ownership.has_value())
        result.container_ownership = Convert(value.container_ownership.value());
    result.container_number = value.container_number;
    return result;
}

inline models::transportations::TransportationEvent Convert(
    const clients::transportations::models::TransportationEvent& value) {
    models::transportations::TransportationEvent result;
    result.action = value.action;
    result.actor = value.actor;
    result.actor_name = value.actor_name;
    result.id = value.id;
    result.occurred_at = value.occurred_at;
    result.reason = value.reason;
    result.route_segment_id = value.route_segment_id;
    if (value.event_kind.has_value())
        result.event_kind = Convert(value.event_kind.value());
    result.revision = value.revision;
    result.route_segments.reserve(value.route_segments.size());
    for (const auto& route_segment : value.route_segments)
        result.route_segments.push_back(Convert(route_segment));
    if (value.before.has_value())
        result.before = Convert(value.before.value());
    result.after = Convert(value.after);
    return result;
}

inline clients::transportations::ApiV1TransportationsCreate::RequestBody Convert(
    const models::transportations::CreateTransportationRequest& value) {
    clients::transportations::ApiV1TransportationsCreate::RequestBody result;
    result.id = value.id;
    result.shipment_id = value.shipment_id;
    result.container_type_code = value.container_type_code;
    result.container_iso_code = value.container_iso_code;
    result.container_number = value.container_number;
    result.hazardous = value.hazardous;
    result.type = Convert(value.type);
    if (value.container_ownership.has_value())
        result.container_ownership = Convert(value.container_ownership.value());
    if (value.route_segments.has_value()) {
        auto& stages = result.route_segments.emplace();
        for (const auto& stage : value.route_segments.value())
            stages.push_back(Convert(stage));
    }
    return result;
}

inline clients::transportations::ApiV1TransportationsUpdate::RequestBody Convert(
    const models::transportations::UpdateTransportationRequest& value) {
    clients::transportations::ApiV1TransportationsUpdate::RequestBody result;
    result.transportation_id = value.transportation_id;
    result.expected_revision = value.expected_revision;
    result.container_type_code = value.container_type_code;
    result.container_iso_code = value.container_iso_code;
    result.container_number = value.container_number;
    result.hazardous = value.hazardous;
    result.type = Convert(value.type);
    if (value.container_ownership.has_value())
        result.container_ownership = Convert(value.container_ownership.value());
    if (value.route_segments) {
        result.route_segments.emplace();
        result.route_segments->reserve(value.route_segments->size());
        for (const auto& stage : *value.route_segments)
            result.route_segments->push_back(Convert(stage));
    }
    return result;
}

inline clients::transportations::models::ListTransportationsRequest ConvertRegistry(
    const models::transportations::ListTransportationsRequest& value) {
    const auto body = Convert(value);
    clients::transportations::models::ListTransportationsRequest result;
    result.after = body.after;
    result.cursor = body.cursor;
    result.descending = body.descending;
    result.filters = body.filters;
    result.route_filters = body.route_filters;
    result.limit = body.limit;
    result.sort = body.sort;
    return result;
}
}  // namespace web_bff::converters
