#pragma once
#include <span>
#include <string_view>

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

// Вложенный список снимка, элементы которого узнаются по ключу (услуги счёта, участки
// маршрута). Изменения элемента идут с предметом {Entity, ключ элемента}.
struct HistoryItems {
    // Путь списка в снимке (через точку).
    std::string_view Path{};
    // Ключ элемента; путь вложенного ключа — через точку (input.id).
    std::string_view Key = "id";
    std::string_view Entity{};
    std::span<const HistoryField> Fields{};
    // Порядок элементов значим: номер элемента (position) меняется при перестановке.
    bool Ordered = false;
    // Поля появившегося или исчезнувшего элемента показываются как изменения от пустого
    // или к пустому. Без них видно только included (и position).
    bool Contents = true;
};

}  // namespace platform::audit
