#pragma once
#include <converters/transportations.hpp>
#include <platform/audit/audit.hpp>
#include <userver/formats/parse/boost_uuid.hpp>

namespace transportations::converters {
inline models::TransportationEvent Convert(const platform::audit::Entry& row) {
    models::TransportationEvent result;
    result.id = row.Id;
    result.actor = row.Actor;
    result.action = row.Action;
    result.occurred_at = row.OccurredAt;
    if (!row.ActorName.empty())
        result.actor_name = row.ActorName;
    if (row.Request.has_value()) {
        const auto& request = *row.Request;
        if (request.HasMember("reason"))
            result.reason = request["reason"].As<std::string>();
        if (request.HasMember("route_segment_id"))
            result.route_segment_id = request["route_segment_id"].As<boost::uuids::uuid>();
        if (request.HasMember("event_kind"))
            result.event_kind = models::ParseEnumScalar(
                request["event_kind"].As<std::string>(), models::EventKind{});
    }
    result.revision = row.Snapshot["revision"].As<std::int64_t>();
    for (const auto& route_segment : row.Snapshot["route_segments"])
        result.route_segments.push_back(Convert(route_segment));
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
