#include <algorithm>
#include <domain/route_dates.hpp>
#include <domain/route_execution.hpp>
#include <models/errors.hpp>
#include <userver/formats/json/value_builder.hpp>

namespace {
namespace models = logistics::models;
namespace json = userver::formats::json;
using logistics::domain::route_dates::DateKind;
using logistics::domain::route_dates::RouteDateValidation;
using platform::ApiError;

// Поля участка поставки: в исполнении перевозки не хранятся.
constexpr std::string_view kSegmentFields[]{"id", "mode", "plan", "sea", "air"};

template <typename Details> bool IsBlank(const std::optional<Details>& value) {
    return !value.has_value() || json::ValueBuilder(value.value()).ExtractValue().IsEmpty();
}

template <typename Details> std::optional<Details> Filled(const std::optional<Details>& value) {
    return IsBlank(value) ? std::nullopt : value;
}

bool IsRail(models::TransportMode mode) {
    return mode == models::TransportMode::Rail || mode == models::TransportMode::InternationalRail;
}

void ValidateInterval(const models::RouteSegment& segment) {
    if (segment.actual_departure_at.has_value() && segment.actual_arrival_at.has_value() &&
        segment.actual_departure_at.value() > segment.actual_arrival_at.value())
        throw ApiError<400>{"invalid_request", "Отправление позже прибытия"};
}

void ValidateRoad(const models::InternationalRoadDetails& value) {
    const RouteDateValidation dates{"invalid_road_date", "invalid_road_sequence",
        "Проверьте последовательность дат автоучастка"};
    dates.ValidateDate(value.planned_loading_date, DateKind::Planned);
    dates.ValidateDate(value.planned_unloading_date, DateKind::Planned);
    dates.ValidateDate(value.departure_date, DateKind::Actual);
    dates.ValidateDate(value.customs_arrival_date, DateKind::Actual);
    dates.ValidateDate(value.customs_departure_date, DateKind::Actual);
    dates.ValidateDate(value.unloading_date, DateKind::Actual);
    dates.ValidateDate(value.cmr_received_date, DateKind::Actual);
    dates.ValidateOrder(value.planned_loading_date, value.planned_unloading_date);
    dates.ValidateOrder(value.departure_date, value.unloading_date);
    dates.ValidateOrder(value.departure_date, value.customs_arrival_date);
    dates.ValidateOrder(value.customs_arrival_date, value.unloading_date);
    dates.ValidateOrder(value.departure_date, value.customs_departure_date);
    dates.ValidateOrder(value.customs_arrival_date, value.customs_departure_date);
    dates.ValidateOrder(value.customs_departure_date, value.unloading_date);
}

void ValidatePickup(const models::PickupDetails& value) {
    const RouteDateValidation dates{"invalid_road_date", "invalid_road_sequence",
        "Проверьте последовательность дат автоучастка"};
    dates.ValidateDate(value.planned_pickup_date, DateKind::Planned);
    dates.ValidateDate(value.planned_delivery_date, DateKind::Planned);
    dates.ValidateDate(value.pickup_date, DateKind::Actual);
    dates.ValidateDate(value.delivery_date, DateKind::Actual);
    dates.ValidateDate(value.ttn_date, DateKind::Actual);
    dates.ValidateOrder(value.planned_pickup_date, value.planned_delivery_date);
    dates.ValidateOrder(value.pickup_date, value.delivery_date);
}

void ValidateRail(const models::RailDetails& rail) {
    const RouteDateValidation dates{"invalid_rail_date", "invalid_rail_sequence",
        "Проверьте последовательность дат ЖД-участка"};
    dates.ValidateDate(rail.etd, DateKind::Planned);
    dates.ValidateDate(rail.eta, DateKind::Planned);
    dates.ValidateDate(rail.departure_date, DateKind::Actual);
    dates.ValidateDate(rail.arrival_date, DateKind::Actual);
    dates.ValidateDate(rail.unloading_date, DateKind::Actual);
    dates.ValidateOrder(rail.etd, rail.eta);
    dates.ValidateOrder(rail.departure_date, rail.arrival_date);
    dates.ValidateOrder(rail.arrival_date, rail.unloading_date);
    dates.ValidateOrder(rail.departure_date, rail.unloading_date);
}

void ResolveStation(std::optional<models::RailwayStation>& station,
    const std::optional<models::RailwayStation>& previous,
    const models::RailwayStations& stations) {
    if (!station.has_value())
        return;
    const auto found = stations.find(station.value().id);
    if (found != stations.end()) {
        station = found->second;
        return;
    }
    if (previous.has_value() && previous.value().id == station.value().id) {
        station = previous;
        return;
    }
    throw ApiError<400>{"station_not_found", "Станция не найдена в справочнике станций"};
}
}  // namespace

namespace logistics::domain::route_execution {
models::RouteSegment FromStored(
    const models::ShipmentRouteSegment& segment, const std::optional<json::Value>& execution) {
    models::RouteSegment result;
    if (execution.has_value()) {
        json::ValueBuilder document(execution.value());
        document["id"] = segment.id;
        document["mode"] = segment.type;
        result = models::ParseModelJson(
            document.ExtractValue(), std::type_identity<models::RouteSegment>{});
    }
    result.id = segment.id;
    result.mode = models::ParseEnumScalar(segment.type, models::TransportMode{});
    result.plan = segment.plan;
    result.sea = segment.sea;
    result.air = segment.air;
    return result;
}

std::optional<json::Value> ToStored(const models::RouteSegment& segment) {
    json::ValueBuilder document(segment);
    for (const auto field : kSegmentFields)
        document.Remove(std::string{field});
    if (document.IsEmpty())
        return std::nullopt;
    return document.ExtractValue();
}

const models::RouteSegment& FindSegment(
    const models::Transportation& transportation, const boost::uuids::uuid& segment_id) {
    const auto found =
        std::find_if(transportation.route_segments.begin(), transportation.route_segments.end(),
            [&](const auto& segment) { return segment.id == segment_id; });
    if (found == transportation.route_segments.end())
        throw ApiError<404>{"route_segment_not_found", "Участок не найден в маршруте поставки"};
    return *found;
}

models::RouteSegment ApplySave(
    models::RouteSegment segment, const models::SaveRouteSegmentRequest& request) {
    segment.contractor_id = request.contractor_id;
    segment.sea_unloading_date = request.sea_unloading_date;
    segment.rail = Filled(request.rail);
    segment.international_road = Filled(request.international_road);
    segment.pickup = Filled(request.pickup);
    return segment;
}

models::RouteSegment ApplyActual(models::RouteSegment segment, models::EventKind event,
    std::chrono::system_clock::time_point occurred_at, ActualChange change) {
    if (segment.mode == models::TransportMode::Sea || segment.mode == models::TransportMode::Air)
        throw ApiError<400>{"shipment_route_owned", "Даты моря и авиа изменяются в поставке"};
    if (segment.international_road.has_value() || segment.pickup.has_value())
        throw ApiError<400>{
            "road_calendar_dates", "Даты автоучастка изменяются в его деталях без времени"};
    if (segment.rail.has_value())
        throw ApiError<400>{
            "rail_calendar_dates", "Даты ЖД-участка изменяются в его деталях без времени"};
    auto& value = event == models::EventKind::Departure ? segment.actual_departure_at
                                                        : segment.actual_arrival_at;
    const bool correction = change == ActualChange::Correction;
    if (value.has_value() != correction)
        throw ApiError<409>{"actual_conflict",
            correction ? "Исправляемый факт отсутствует"
                       : "Факт уже записан; используйте команду исправления"};
    value = occurred_at;
    return segment;
}

void Validate(const models::RouteSegment& segment) {
    ValidateInterval(segment);
    if (segment.international_road.has_value()) {
        if (segment.mode != models::TransportMode::InternationalRoad)
            throw ApiError<400>{"unexpected_road_details",
                "Поля международного авто доступны только соответствующему участку"};
        ValidateRoad(segment.international_road.value());
    }
    if (segment.pickup.has_value()) {
        if (segment.mode != models::TransportMode::Road &&
            segment.mode != models::TransportMode::Pickup)
            throw ApiError<400>{
                "unexpected_pickup_details", "Поля вывоза доступны только участку вывоза"};
        ValidatePickup(segment.pickup.value());
    }
    if (segment.sea_unloading_date.has_value()) {
        if (segment.mode != models::TransportMode::Sea)
            throw ApiError<400>{"unexpected_sea_unloading_date",
                "Дата морской выгрузки доступна только для морского участка"};
        const RouteDateValidation dates{"invalid_sea_unloading_date", "invalid_sea_sequence",
            "Проверьте последовательность дат морского участка"};
        dates.ValidateDate(segment.sea_unloading_date.value(), DateKind::Actual);
    }
    if (segment.rail.has_value()) {
        if (!IsRail(segment.mode))
            throw ApiError<400>{"unexpected_rail_details",
                "Детали ЖД доступны только для железнодорожных участков"};
        ValidateRail(segment.rail.value());
    }
}

std::set<boost::uuids::uuid> Counterparties(const models::RouteSegment& segment) {
    std::set<boost::uuids::uuid> ids;
    const auto add = [&](const std::optional<boost::uuids::uuid>& id) {
        if (id.has_value())
            ids.insert(id.value());
    };
    add(segment.contractor_id);
    if (segment.international_road.has_value()) {
        const auto& road = segment.international_road.value();
        add(road.loading_terminal_id);
        add(road.unloading_terminal_id);
        add(road.customs_terminal_id);
    }
    return ids;
}

std::vector<boost::uuids::uuid> RailwayStationIds(const models::RouteSegment& segment) {
    std::set<boost::uuids::uuid> ids;
    if (segment.rail.has_value()) {
        const auto& rail = segment.rail.value();
        if (rail.origin_station.has_value())
            ids.insert(rail.origin_station.value().id);
        if (rail.destination_station.has_value())
            ids.insert(rail.destination_station.value().id);
    }
    return {ids.begin(), ids.end()};
}

void ResolveRailwayStations(models::RouteSegment& segment, const models::RouteSegment& previous,
    const models::RailwayStations& stations) {
    if (!segment.rail.has_value())
        return;
    const models::RailDetails empty;
    const auto& saved = previous.rail.has_value() ? previous.rail.value() : empty;
    auto& rail = segment.rail.value();
    ResolveStation(rail.origin_station, saved.origin_station, stations);
    ResolveStation(rail.destination_station, saved.destination_station, stations);
}
}  // namespace logistics::domain::route_execution
