#pragma once
#include <algorithm>
#include <optional>
#include <platform/audit/audit.hpp>
#include <span>
#include <string>
#include <string_view>
#include <userver/formats/json/value.hpp>
#include <vector>

// Изменения записи истории в общем формате: сервис описывает поля снимка, библиотека
// сравнивает снимки «до» и «после». Подписи полей и значений, формат дат и чисел выбирает фронт.
namespace platform::audit {

// Вид значения поля. Совпадает с видами полей реестров, чтобы фронт показывал значения
// одинаково в реестре и в истории.
// Money — сумма в минимальных единицах и валюта одним значением: «150000 RUB».
enum class ValueKind { Text, Code, Ref, Date, Number, Flag, Set, List, Money };

constexpr std::string_view ValueKindName(ValueKind kind) {
    switch (kind) {
    case ValueKind::Text:
        return "text";
    case ValueKind::Code:
        return "code";
    case ValueKind::Ref:
        return "ref";
    case ValueKind::Date:
        return "date";
    case ValueKind::Number:
        return "number";
    case ValueKind::Flag:
        return "flag";
    case ValueKind::Set:
        return "set";
    case ValueKind::List:
        return "list";
    case ValueKind::Money:
        return "money";
    }
    return "text";
}

// Поле снимка, изменения которого показываются в истории.
struct HistoryField {
    // Ключ в снимке и имя поля в API; путь вложенного поля — через точку (invoice_rate.date).
    std::string_view Name{};
    ValueKind Kind = ValueKind::Text;
    // Знаков после запятой у числа в целых единицах: 2 у сумм в копейках.
    int Scale = 0;
    // Справочник подписи ссылки или кода из другого сервиса (например, employees).
    std::string_view Lookup{};
    // Для List: поля элемента, из которых складывается строка значения.
    std::span<const std::string_view> Parts{};
    // Для Money: ключ снимка с валютой суммы.
    std::string_view Currency{};
};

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

}  // namespace platform::audit
