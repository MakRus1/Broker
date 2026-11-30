#pragma once
#include <audit/actions.hpp>
#include <converters/counterparties.hpp>
#include <platform/audit/audit.hpp>
#include <userver/formats/parse/common_containers.hpp>

namespace counterparties::converters {
inline models::CounterpartySnapshot ReadSnapshot(const userver::formats::json::Value& document) {
    // Старые записи содержат только известные на тот момент поля.
    userver::formats::json::ValueBuilder snapshot(document);
    snapshot.Remove("id");
    snapshot.Remove("revision");
    return models::ParseModelJson(
        snapshot.ExtractValue(), std::type_identity<models::CounterpartySnapshot>{});
}

inline models::CounterpartyEvent Convert(const platform::audit::Entry& row) {
    models::CounterpartyEvent event;
    event.id = row.Id;
    event.actor = row.Actor;
    event.action = row.Action;
    event.occurred_at = row.OccurredAt;
    if (!row.ActorName.empty())
        event.actor_name = row.ActorName;
    event.revision = row.Revision;
    event.after = ReadSnapshot(row.After);
    if (row.Before.has_value() && event.action != audit::kCreateCounterparty.Name) {
        const auto& previous = row.Before.value();
        const auto revision = previous["revision"].As<std::optional<std::int64_t>>();
        // Не выдаём снимок через пропуск редакций за достоверное состояние «до».
        if (revision.has_value() && event.revision.has_value() &&
            revision.value() + 1 == event.revision.value())
            event.before = ReadSnapshot(previous);
    }
    return event;
}

inline std::vector<models::CounterpartyEvent> Convert(
    const std::vector<platform::audit::Entry>& rows) {
    std::vector<models::CounterpartyEvent> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(Convert(row));
    return result;
}
}  // namespace counterparties::converters
