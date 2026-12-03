#pragma once
#include <vector>

namespace web_bff::converters {
// Изменения записи истории в общем формате: модели сервисов и web_bff совпадают по полям.
template <typename Out, typename In>
std::vector<Out> ConvertHistoryChanges(const std::vector<In>& changes) {
    std::vector<Out> result;
    result.reserve(changes.size());
    for (const auto& change : changes) {
        Out value;
        value.field = change.field;
        value.kind = ParseEnumScalar(EnumValue(change.kind), decltype(value.kind){});
        value.scale = change.scale;
        value.lookup = change.lookup;
        value.before = change.before;
        value.after = change.after;
        if (change.subject.has_value()) {
            value.subject.emplace();
            value.subject->entity = change.subject->entity;
            value.subject->id = change.subject->id;
        }
        result.push_back(std::move(value));
    }
    return result;
}

// Событие истории из общей схемы schemas/openapi/history.yaml: у сервиса и web_bff она одна.
template <typename Out, typename In>
std::vector<Out> ConvertHistoryEvents(const std::vector<In>& events) {
    std::vector<Out> result;
    result.reserve(events.size());
    for (const auto& event : events) {
        Out value;
        value.id = event.id;
        value.action = event.action;
        value.actor = event.actor;
        value.actor_name = event.actor_name;
        value.occurred_at = event.occurred_at;
        value.revision = event.revision;
        value.entity = event.entity;
        value.entity_id = event.entity_id;
        value.changes =
            ConvertHistoryChanges<typename decltype(value.changes)::value_type>(event.changes);
        result.push_back(std::move(value));
    }
    return result;
}

// Запрос истории из общей схемы в тело запроса сервиса.
template <typename Body, typename Request> Body ConvertHistoryRequest(const Request& request) {
    return {.before = request.before, .id = request.id, .limit = request.limit};
}
}  // namespace web_bff::converters
