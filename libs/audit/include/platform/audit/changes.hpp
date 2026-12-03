#pragma once
#include <algorithm>
#include <cstdint>
#include <iterator>
#include <optional>
#include <platform/audit/audit.hpp>
#include <platform/audit/field.hpp>
#include <span>
#include <string>
#include <string_view>
#include <userver/formats/json/inline.hpp>
#include <userver/formats/json/value.hpp>
#include <vector>

// Изменения записи истории в общем формате: сервис описывает поля снимка, библиотека
// сравнивает снимки «до» и «после». Подписи полей и значений, формат дат и чисел выбирает фронт.
namespace platform::audit {

// К чему относится изменение внутри события: например, услуга в счёте или счёт,
// который оплатил платёж. Нет — к самой сущности события.
struct Subject {
    std::string Entity;
    std::string Id;
};

struct Change {
    const HistoryField* Field = nullptr;
    // Нет — состояние «до» не известно (первая запись или пропуск редакций).
    std::optional<std::vector<std::string>> Before{};
    std::vector<std::string> After{};
    std::optional<Subject> On{};
};

namespace detail {
inline std::string Scalar(const userver::formats::json::Value& value) {
    if (value.IsString())
        return value.As<std::string>();
    if (value.IsBool())
        return value.As<bool>() ? "true" : "false";
    if (value.IsInt64() || value.IsUInt64() || value.IsInt())
        return std::to_string(value.As<std::int64_t>());
    return ToString(value);
}

inline std::string Item(const HistoryField& field, const userver::formats::json::Value& item) {
    if (field.Parts.empty() || !item.IsObject())
        return Scalar(item);
    std::string result;
    for (const auto part : field.Parts) {
        if (!item.HasMember(part) || item[part].IsNull())
            continue;
        const auto text = Scalar(item[part]);
        if (text.empty())
            continue;
        result += (result.empty() ? "" : " · ") + text;
    }
    return result;
}
}  // namespace detail

// Значение поля в снимке; пустой список — поле не заполнено. Поле, которого нет в старом
// снимке, тоже считается незаполненным.
namespace detail {
// Значение по пути через точку; отсутствующее поле — IsMissing.
inline userver::formats::json::Value At(
    const userver::formats::json::Value& snapshot, std::string_view path) {
    auto value = snapshot;
    while (!path.empty()) {
        const auto dot = path.find('.');
        const std::string key{path.substr(0, dot)};
        if (!value.IsObject() || !value.HasMember(key))
            return {};
        value = value[key];
        path = dot == std::string_view::npos ? std::string_view{} : path.substr(dot + 1);
    }
    return value;
}
}  // namespace detail

inline std::vector<std::string> FieldValue(
    const HistoryField& field, const userver::formats::json::Value& snapshot) {
    std::vector<std::string> result;
    if (!snapshot.IsObject())
        return result;
    const auto value = detail::At(snapshot, field.Name);
    if (value.IsMissing() || value.IsNull())
        return result;
    if (value.IsArray()) {
        for (const auto& item : value)
            result.push_back(detail::Item(field, item));
        // Порядок набора не является изменением; порядок списка — является.
        if (field.Kind == ValueKind::Set)
            std::ranges::sort(result);
        return result;
    }
    auto text = detail::Scalar(value);
    if (field.Kind == ValueKind::Money && !field.Currency.empty()) {
        const auto currency = detail::At(snapshot, field.Currency);
        if (currency.IsString())
            text += " " + currency.As<std::string>();
    }
    // Пустая строка и отсутствие значения показываются одинаково.
    if (!text.empty() || field.Kind == ValueKind::Flag)
        result.push_back(std::move(text));
    return result;
}

// Изменённые поля между снимками. Без снимка «до» в изменения попадают заполненные поля
// снимка «после» — так показывается создание и запись после пропуска редакций.
inline std::vector<Change> Diff(std::span<const HistoryField> fields,
    const std::optional<userver::formats::json::Value>& before,
    const userver::formats::json::Value& after, const std::optional<Subject>& on = std::nullopt) {
    std::vector<Change> result;
    for (const auto& field : fields) {
        auto now = FieldValue(field, after);
        if (!before.has_value()) {
            // «Нет» у флага без снимка «до» не показывается: это значение по умолчанию.
            const bool unset = now.empty() ||
                (field.Kind == ValueKind::Flag && now == std::vector<std::string>{"false"});
            if (!unset)
                result.push_back(
                    {.Field = &field, .Before = std::nullopt, .After = std::move(now), .On = on});
            continue;
        }
        auto previous = FieldValue(field, before.value());
        if (previous == now)
            continue;
        result.push_back(
            {.Field = &field, .Before = std::move(previous), .After = std::move(now), .On = on});
    }
    return result;
}

// Появление и исчезновение элемента списка: флаг included у предмета изменения.
inline constexpr HistoryField kItemIncluded{.Name = "included", .Kind = ValueKind::Flag};
// Номер элемента упорядоченного списка, начиная с 1.
inline constexpr HistoryField kItemPosition{.Name = "position", .Kind = ValueKind::Number};

namespace detail {
struct ListItem {
    std::string Key;
    std::int64_t Position = 0;
    userver::formats::json::Value Value;
};

inline std::vector<ListItem> ListItems(
    const HistoryItems& items, const userver::formats::json::Value& snapshot) {
    std::vector<ListItem> result;
    const auto list = At(snapshot, items.Path);
    if (!list.IsArray())
        return result;
    std::int64_t position = 0;
    for (const auto& item : list) {
        ++position;
        const auto key = At(item, items.Key);
        if (!key.IsMissing() && !key.IsNull())
            result.push_back({.Key = Scalar(key), .Position = position, .Value = item});
    }
    return result;
}

inline const ListItem* FindItem(const std::vector<ListItem>& items, const std::string& key) {
    const auto found = std::ranges::find(items, key, &ListItem::Key);
    return found == items.end() ? nullptr : &*found;
}
}  // namespace detail

// Изменения элементов вложенного списка. Элемент узнаётся по ключу, поэтому перестановка
// меняет только position, а не все поля. Появление — included «нет» → «да», исчезновение —
// наоборот. Без снимка «до» состояние «до» не известно ни у одного элемента.
inline std::vector<Change> ItemChanges(const HistoryItems& items,
    const std::optional<userver::formats::json::Value>& before,
    const userver::formats::json::Value& after) {
    const auto now = detail::ListItems(items, after);
    const auto old = before.has_value() ? detail::ListItems(items, before.value())
                                        : std::vector<detail::ListItem>{};
    const auto empty = userver::formats::json::MakeObject();
    std::vector<Change> result;
    const auto append = [&](const detail::ListItem* previous, const detail::ListItem* current) {
        const Subject on{.Entity = std::string{items.Entity},
            .Id = current != nullptr ? current->Key : previous->Key};
        const auto unknown = !before.has_value();
        if (unknown || (previous == nullptr) != (current == nullptr))
            result.push_back({.Field = &kItemIncluded,
                .Before = unknown ? std::nullopt
                                  : std::optional{std::vector<std::string>{
                                        previous != nullptr ? "true" : "false"}},
                .After = {current != nullptr ? "true" : "false"},
                .On = on});
        if (items.Ordered) {
            const auto position = [](const detail::ListItem* item) {
                return item == nullptr ? std::vector<std::string>{}
                                       : std::vector<std::string>{std::to_string(item->Position)};
            };
            auto was = unknown ? std::nullopt : std::optional{position(previous)};
            auto is = position(current);
            if (was != is)
                result.push_back({.Field = &kItemPosition,
                    .Before = std::move(was),
                    .After = std::move(is),
                    .On = on});
        }
        if (!items.Contents && (previous == nullptr || current == nullptr))
            return;
        std::optional<userver::formats::json::Value> from;
        if (!unknown)
            from = previous != nullptr ? previous->Value : empty;
        auto fields = Diff(items.Fields, from, current != nullptr ? current->Value : empty, on);
        result.insert(result.end(), std::make_move_iterator(fields.begin()),
            std::make_move_iterator(fields.end()));
    };
    for (const auto& item : now)
        append(detail::FindItem(old, item.Key), &item);
    for (const auto& item : old)
        if (detail::FindItem(now, item.Key) == nullptr)
            append(&item, nullptr);
    return result;
}

// Снимок «до» записи журнала, если он достоверен: предыдущая запись истории ровно на одну
// редакцию раньше. Снимки сущностей без редакций сравниваются как есть.
inline std::optional<userver::formats::json::Value> ReliableBefore(const Entry& entry) {
    if (!entry.Before.has_value())
        return std::nullopt;
    const auto& previous = entry.Before.value();
    const auto known = [](const userver::formats::json::Value& value) {
        return !value.IsMissing() && !value.IsNull();
    };
    const auto before = previous["revision"];
    const auto after = entry.After["revision"];
    if (!known(after))
        return previous;
    // У предыдущего снимка без редакции нельзя проверить, что между ними нет пропуска.
    if (!known(before) || before.As<std::int64_t>() + 1 != after.As<std::int64_t>())
        return std::nullopt;
    return previous;
}

inline std::vector<Change> Changes(std::span<const HistoryField> fields, const Entry& entry) {
    return Diff(fields, ReliableBefore(entry), entry.After);
}

// Изменения в модели API сервиса (сгенерированная HistoryChange).
template <typename Model> std::vector<Model> ConvertChanges(const std::vector<Change>& changes) {
    std::vector<Model> result;
    result.reserve(changes.size());
    for (const auto& change : changes) {
        Model model;
        model.field = std::string{change.Field->Name};
        model.kind =
            ParseEnumScalar(std::string{ValueKindName(change.Field->Kind)}, decltype(model.kind){});
        if (change.Field->Scale > 0)
            model.scale = change.Field->Scale;
        if (!change.Field->Lookup.empty())
            model.lookup = std::string{change.Field->Lookup};
        model.before = change.Before;
        model.after = change.After;
        if constexpr (requires { model.subject; }) {
            if (change.On.has_value()) {
                model.subject.emplace();
                model.subject->entity = change.On->Entity;
                model.subject->id = change.On->Id;
            }
        }
        result.push_back(std::move(model));
    }
    return result;
}

// Заполняет общие поля события истории в модели API (HistoryEvent из
// schemas/openapi/history.yaml) и изменения. Особые поля события не трогает.
template <typename Event>
void FillEvent(Event& event, const Entry& entry, const std::vector<Change>& changes) {
    event.id = entry.Id;
    event.action = entry.Action;
    event.actor = entry.Actor;
    if (!entry.ActorName.empty())
        event.actor_name = entry.ActorName;
    event.occurred_at = entry.OccurredAt.GetUnderlying();
    if constexpr (requires { event.revision = entry.Revision; })
        event.revision = entry.Revision;
    else
        event.revision = entry.Revision.value_or(0);
    if constexpr (requires { event.entity = entry.Entity; })
        event.entity = entry.Entity;
    if constexpr (requires { event.entity_id = entry.EntityId; })
        event.entity_id = entry.EntityId;
    event.changes = ConvertChanges<typename decltype(event.changes)::value_type>(changes);
}

template <typename Event>
Event ConvertEvent(const Entry& entry, const std::vector<Change>& changes) {
    Event event;
    FillEvent(event, entry, changes);
    return event;
}

// События истории по каталогу полей сущности: изменения относительно достоверного снимка
// «до» (ReliableBefore), новые события первыми — в порядке entries.
template <typename Event>
std::vector<Event> Events(const std::vector<Entry>& entries, std::span<const HistoryField> fields) {
    std::vector<Event> result;
    result.reserve(entries.size());
    for (const auto& entry : entries)
        result.push_back(ConvertEvent<Event>(entry, Changes(fields, entry)));
    return result;
}

namespace detail {
inline std::optional<userver::formats::json::Value> AtRoot(
    const std::optional<userver::formats::json::Value>& snapshot, std::string_view root) {
    if (!snapshot.has_value() || root.empty())
        return snapshot;
    return At(snapshot.value(), root);
}
}  // namespace detail

template <typename Snapshot, std::size_t N, std::size_t F>
template <typename Event, typename Extra>
std::vector<Event> History<Snapshot, N, F>::Events(
    const std::vector<Entry>& entries, Extra extra) const {
    std::vector<Event> result;
    result.reserve(entries.size());
    for (const auto& entry : entries) {
        std::vector<Change> changes;
        if (entry.Entity == Entity) {
            const auto before = TrustPrevious ? entry.Before : ReliableBefore(entry);
            changes = Diff(Fields, detail::AtRoot(before, RootPath),
                detail::AtRoot(entry.After, RootPath).value());
            for (std::size_t index = 0; index < ListCount; ++index) {
                auto items = ItemChanges(Lists[index], before, entry.After);
                changes.insert(changes.end(), std::make_move_iterator(items.begin()),
                    std::make_move_iterator(items.end()));
            }
        } else {
            // Записи другой сущности: по её полям, если они описаны через With.
            for (std::size_t index = 0; index < PartCount; ++index)
                if (entry.Entity == Parts[index].Entity)
                    changes = Changes(Parts[index].Fields, entry);
        }
        Event event;
        extra(entry, event, changes);
        FillEvent(event, entry, changes);
        result.push_back(std::move(event));
    }
    return result;
}

template <typename Snapshot, std::size_t N, std::size_t F>
template <typename Event, typename Request, typename Extra>
std::vector<Event> History<Snapshot, N, F>::Read(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const Request& request, Extra extra) const {
    return Read<Event>(
        transaction, organization, request.id, request.before, request.limit, std::move(extra));
}

template <typename Snapshot, std::size_t N, std::size_t F>
template <typename Event, typename Extra>
std::vector<Event> History<Snapshot, N, F>::Read(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id,
    std::optional<std::int64_t> before, std::int64_t limit, Extra extra) const {
    return Events<Event>(
        List(transaction, organization, *this, id, before, limit), std::move(extra));
}

}  // namespace platform::audit
