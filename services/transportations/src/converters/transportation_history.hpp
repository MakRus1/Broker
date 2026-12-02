#pragma once
#include <array>
#include <converters/transportations.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>
#include <userver/formats/parse/boost_uuid.hpp>

namespace transportations::converters {
namespace history {
using Kind = platform::audit::ValueKind;
// Поля карточки перевозки в истории; маршрут и фактические даты показываются отдельно.
inline constexpr std::array<platform::audit::HistoryField, 6> kCardFields{{
    {.Name = "type", .Kind = Kind::Code},
    {.Name = "hazardous", .Kind = Kind::Flag},
    {.Name = "container_type_code", .Kind = Kind::Code},
    {.Name = "container_iso_code", .Kind = Kind::Code},
    {.Name = "container_ownership", .Kind = Kind::Code},
    {.Name = "container_number"},
}};
}  // namespace history

inline models::TransportationEvent Convert(const platform::audit::Entry& row) {
    models::TransportationEvent result;
    result.id = row.Id;
    result.actor = row.Actor;
    result.action = row.Action;
    result.occurred_at = row.OccurredAt;
    if (!row.ActorName.empty())
        result.actor_name = row.ActorName;
    const auto& request = row.Request;
    if (request.HasMember("reason"))
        result.reason = request["reason"].As<std::string>();
    if (request.HasMember("route_segment_id"))
        result.route_segment_id = request["route_segment_id"].As<boost::uuids::uuid>();
    if (request.HasMember("event_kind"))
        result.event_kind =
            models::ParseEnumScalar(request["event_kind"].As<std::string>(), models::EventKind{});
    result.revision = row.After["revision"].As<std::int64_t>();
    for (const auto& route_segment : row.After["route_segments"])
        result.route_segments.push_back(Convert(route_segment));
    // «До» — только если предыдущая запись истории ровно на одну редакцию раньше.
    result.changes = platform::audit::ConvertChanges<models::HistoryChange>(
        platform::audit::Changes(history::kCardFields, row));
    return result;
}

inline std::vector<models::TransportationEvent> Convert(
    const std::vector<platform::audit::Entry>& rows) {
    std::vector<models::TransportationEvent> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(Convert(row));
    return result;
}
}  // namespace transportations::converters
