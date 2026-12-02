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
}  // namespace web_bff::converters
