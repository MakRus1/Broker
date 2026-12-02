#pragma once
#include <algorithm>
#include <boost/uuid/string_generator.hpp>
#include <platform/registry_query.hpp>
#include <set>
#include <userver/utils/datetime/date.hpp>
#include <utility>

namespace platform::registry {
class FilterError : public std::invalid_argument {
  public:
    using std::invalid_argument::invalid_argument;
};

// Вид поля задаёт его поведение в фильтрах, сортировке и списке значений.
// Text — свободный текст: значения, «содержит» и сортировка без учёта регистра (ICU).
// Code — коды (статус, валюта, страна): точные значения из списка, поиск без учёта регистра.
// Ref — UUID-идентификатор с подписью (Label) или справочником (Lookup).
// Date, Number, Flag — дата, число, да/нет. Set — массив текстовых значений.
// Money — сумма в минимальных единицах; валюта строки берётся из поля CurrencyField.
enum class FieldKind { Text, Code, Ref, Date, Number, Flag, Set, Money };

// Способ фильтрации поля в API: список значений, набор, диапазон дат, да/нет, число, сумма.
enum class FilterKind { Values, Set, Date, Boolean, Number, Money };

constexpr std::string_view FilterKindName(FilterKind kind) {
    switch (kind) {
    case FilterKind::Set:
        return "set";
    case FilterKind::Date:
        return "date";
    case FilterKind::Boolean:
        return "boolean";
    case FilterKind::Number:
        return "number";
    case FilterKind::Money:
        return "money";
    case FilterKind::Values:
        break;
    }
    return "values";
}

// Поле реестра описывается один раз. Column — SQL-значение колонки; составное выражение
// берётся в скобки. Выражения сравнения, поиска и сортировки строит библиотека, индексы
// в миграциях пишутся по тому же шаблону (см. Folded).
struct RegistryField {
    std::string_view Name{};
    FieldKind Kind = FieldKind::Code;
    std::string_view Column{};
    // Подпись значения в списке вариантов; по умолчанию сама колонка.
    std::string_view Label{};
    std::string_view Lookup{};
    // Своя сортировка (например, пустые даты в конце); по умолчанию выражение сравнения.
    std::string_view Sort{};
    // Номера сортируются «естественно»: 2 раньше 10.
    bool Natural = false;
    // Сортировка по подписи без учёта регистра (например, роль по её названию).
    bool SortByLabel = false;
    // Знаков после запятой при показе числа: 2 у сумм в копейках, 3 у тысячных долей.
    int Scale = 0;
    // Известные коды поля в порядке показа. Сортировка идёт по этому порядку, подписи
    // кодов и поиск по ним делает фронт, поэтому в SQL нет текстов на одном языке.
    std::span<const std::string_view> Codes{};
    // Поле реестра с валютой суммы (для Money).
    std::string_view CurrencyField{};
    bool Sortable = true;
    bool Visible = true;
    // Идентификатор строки: сортировка и курсор по нему без отдельного ключа.
    bool Identity = false;

    // Тип параметров следует из вида поля.
    SqlType ValueType() const {
        switch (Kind) {
        case FieldKind::Ref:
            return SqlType::Uuid;
        case FieldKind::Date:
            return SqlType::Date;
        case FieldKind::Number:
        case FieldKind::Money:
            return SqlType::BigInt;
        case FieldKind::Flag:
            return SqlType::Boolean;
        default:
            return SqlType::Text;
        }
    }

    FilterKind Filter() const {
        switch (Kind) {
        case FieldKind::Set:
            return FilterKind::Set;
        case FieldKind::Date:
            return FilterKind::Date;
        case FieldKind::Flag:
            return FilterKind::Boolean;
        case FieldKind::Number:
            return FilterKind::Number;
        case FieldKind::Money:
            return FilterKind::Money;
        default:
            return FilterKind::Values;
        }
    }

    bool CaseInsensitive() const {
        return Kind == FieldKind::Text;
    }

    bool Numeric() const {
        return Kind == FieldKind::Number || Kind == FieldKind::Money;
    }

    std::string_view LabelSql() const {
        return Label.empty() ? Column : Label;
    }

    // Нижний регистр по Unicode не зависит от локали базы. Индексы строятся по этому выражению.
    static std::string Folded(std::string_view value, std::string_view collation) {
        return "lower(" + std::string{value} + " COLLATE \"und-x-icu\") COLLATE " +
            std::string{collation};
    }

    // Выражение для точных значений, ключа списка вариантов и «пусто».
    std::string MatchSql() const {
        if (Kind != FieldKind::Text)
            return std::string{Column};
        return Folded(Column, Natural ? "public.registry_number_order" : "\"C\"");
    }

    // Выражение «содержит»: всегда текст в нижнем регистре.
    std::string SearchSql() const {
        if (Kind == FieldKind::Text)
            return Folded(Column, "\"C\"");
        return Folded("COALESCE((" + std::string{LabelSql()} + ")::TEXT, '')", "\"C\"");
    }

    std::string SortSql() const {
        if (!Sort.empty())
            return std::string{Sort};
        if (SortByLabel)
            return Folded(LabelSql(), "\"C\"");
        if (!Codes.empty())
            return CodeOrderSql();
        // Пустое число идёт первым по возрастанию: курсор не может хранить NULL.
        if (Numeric())
            return "COALESCE(" + std::string{Column} + ", -9223372036854775807)";
        if (Kind == FieldKind::Flag)
            return "(CASE WHEN " + std::string{Column} + " THEN '1' ELSE '0' END) COLLATE \"C\"";
        return MatchSql();
    }

    // Позиция кода в Codes; неизвестный код идёт последним.
    std::string CodeOrderSql() const {
        std::string codes;
        for (const auto code : Codes) {
            if (code.find('\'') != std::string_view::npos)
                throw std::logic_error{"Код поля реестра не может содержать кавычку"};
            codes += (codes.empty() ? "'" : ", '") + std::string{code} + "'";
        }
        return "COALESCE(array_position(ARRAY[" + codes + "]::TEXT[], (" + std::string{Column} +
            ")::TEXT), " + std::to_string(Codes.size() + 1) + ")::BIGINT";
    }

    bool SortsAsNumber() const {
        if (!Sort.empty() || SortByLabel)
            return false;
        return Numeric() || !Codes.empty();
    }

    SqlType SortType() const {
        if (Kind == FieldKind::Date)
            return SqlType::Date;
        if (SortsAsNumber())
            return SqlType::BigInt;
        if (Kind == FieldKind::Ref && Sort.empty() && !SortByLabel)
            return ValueType();
        return SqlType::Text;
    }

    CursorKeyType SortCursor() const {
        if (Kind == FieldKind::Date)
            return CursorKeyType::Date;
        if (SortsAsNumber())
            return CursorKeyType::Int64;
        return CursorKeyType::Text;
    }
};

// Идентификатор реестра для QueryBuilder: сортировка по умолчанию и связка курсора.
inline FieldDefinition IdentityOf(std::span<const RegistryField> fields) {
    for (const auto& field : fields)
        if (field.Identity)
            return {.Name = field.Name,
                .Expression = field.Column,
                .Type = field.ValueType(),
                .ById = true};
    throw std::logic_error{"В реестре нет поля-идентификатора"};
}

inline const RegistryField& FindField(
    std::span<const RegistryField> fields, std::string_view name) {
    for (const auto& field : fields)
        if (field.Name == name)
            return field;
    throw FilterError{"Поле не поддерживает фильтрацию"};
}

inline Order RegistryOrderBy(std::span<const RegistryField> fields, std::string_view name) {
    const auto& field = FindField(fields, name);
    if (!field.Sortable)
        throw FilterError{"Сортировка по этому полю недоступна"};
    if (field.Identity)
        return {.Expression = std::string{field.Column}, .ById = true, .Type = field.ValueType()};
    return {
        .Expression = field.SortSql(), .Type = field.SortType(), .CursorType = field.SortCursor()};
}

inline void ValidateValue(const RegistryField& field, const std::string& value) {
    if (value.empty())
        return;
    if (field.Kind == FieldKind::Flag && value != "true" && value != "false")
        throw FilterError{"Некорректное логическое значение"};
    if (field.Kind == FieldKind::Ref)
        try {
            boost::uuids::string_generator{}(value);
        } catch (const std::exception&) {
            throw FilterError{"Некорректный идентификатор"};
        }
}

// Точные значения поля. Текст сравнивается в нижнем регистре, значения приводятся в C++.
inline void WhereFieldValues(
    QueryBuilder& builder, const RegistryField& field, const std::vector<std::string>& values) {
    const auto match = field.MatchSql();
    const FieldDefinition definition{
        .Name = field.Name, .Expression = match, .Type = field.ValueType()};
    builder.WhereValues(definition, values, field.CaseInsensitive(), field.Kind == FieldKind::Set);
}

// «Содержит» по полю: строка поиска и выражение в нижнем регистре.
inline void WhereSearch(
    QueryBuilder& builder, const RegistryField& field, const std::optional<std::string>& value) {
    builder.WhereContains(Field<std::string>{field.Name, field.SearchSql()}, value);
}

// Одно точное значение поля, если оно задано. Текст сравнивается в нижнем регистре.
template <typename T>
void WhereEqual(QueryBuilder& builder, const RegistryField& field, const std::optional<T>& value) {
    if (!value.has_value())
        return;
    if constexpr (std::is_same_v<T, std::string>) {
        builder.WhereEqual(Field<std::string>{field.Name, field.MatchSql()},
            field.CaseInsensitive() ? userver::utils::text::ToLower(value.value()) : value.value());
    } else {
        builder.WhereEqual(Field<T>{field.Name, field.MatchSql()}, value.value());
    }
}

inline void ApplyCandidates(QueryBuilder& builder, const RegistryField& field,
    const std::optional<std::vector<std::string>>& candidates) {
    if (!candidates.has_value())
        return;
    for (const auto& value : candidates.value())
        ValidateValue(field, value);
    WhereFieldValues(builder, field, candidates.value());
}

// Условие по числу: оператор берётся из фиксированного набора, значения — параметры.
template <typename Condition>
void WhereNumber(QueryBuilder& builder, const RegistryField& field, const Condition& condition) {
    const auto op = std::string{EnumValue(condition.op)};
    const FieldDefinition definition{
        .Name = field.Name, .Expression = field.Column, .Type = field.ValueType()};
    if (op == "between") {
        if (!condition.to.has_value())
            throw FilterError{"Для «между» укажите верхнюю границу"};
        if (condition.to.value() < condition.value)
            throw FilterError{"Нижняя граница больше верхней"};
        builder.WhereCompare(definition, ">=", condition.value);
        builder.WhereCompare(definition, "<=", condition.to.value());
        return;
    }
    if (condition.to.has_value())
        throw FilterError{"Верхняя граница нужна только для «между»"};
    static constexpr std::array<std::pair<std::string_view, std::string_view>, 5> kOperators{{
        {"eq", "="},
        {"lt", "<"},
        {"le", "<="},
        {"gt", ">"},
        {"ge", ">="},
    }};
    for (const auto& [name, sql] : kOperators)
        if (op == name) {
            builder.WhereCompare(definition, sql, condition.value);
            return;
        }
    throw FilterError{"Неизвестное условие для числа"};
}

// Условия по сумме через «или»: каждое ограничивает валюту, сумму или и то и другое.
template <typename Conditions>
void WhereMoney(QueryBuilder& builder, std::span<const RegistryField> fields,
    const RegistryField& field, const Conditions& conditions) {
    if (field.CurrencyField.empty())
        throw std::logic_error{"У суммы реестра не указано поле валюты"};
    const auto& currency = FindField(fields, field.CurrencyField);
    for (const auto& condition : conditions)
        if (!condition.currency.has_value() && !condition.number.has_value())
            throw FilterError{"Укажите валюту или условие по сумме"};
    builder.WhereAnyOf(conditions, [&](QueryBuilder& nested, const auto& condition) {
        WhereEqual(nested, currency, condition.currency);
        if (condition.number.has_value())
            WhereNumber(nested, field, condition.number.value());
    });
}

template <typename Filters>
void ApplyFilters(QueryBuilder& builder, std::span<const RegistryField> fields,
    const Filters& filters, const std::optional<std::string>& exclude = std::nullopt) {
    if (!filters.has_value())
        return;
    std::set<std::string> used;
    for (const auto& filter : filters.value()) {
        const auto& field = FindField(fields, filter.field);
        if (!used.insert(filter.field).second)
            throw FilterError{"Условия одного поля должны быть объединены"};
        const bool range = filter.date_from.has_value() || filter.date_to.has_value();
        bool number = false;
        if constexpr (requires { filter.number; })
            number = filter.number.has_value();
        bool money = false;
        if constexpr (requires { filter.money; })
            money = filter.money.has_value();
        const int modes = filter.values.has_value() + filter.query.has_value() +
            filter.empty.has_value() + range + number + money;
        if (modes != 1)
            throw FilterError{"Укажите один способ фильтрации поля"};
        const bool date = field.Kind == FieldKind::Date;
        if (range && !date)
            throw FilterError{"Диапазон дат доступен только для даты"};
        if (date && !range && !filter.empty.has_value())
            throw FilterError{"Для даты укажите диапазон или заполненность"};
        if (filter.date_from.has_value() && filter.date_to.has_value() &&
            filter.date_from.value() > filter.date_to.value())
            throw FilterError{"Начало периода позже окончания"};
        if (filter.query.has_value() && field.Filter() != FilterKind::Values)
            throw FilterError{"Поиск по вхождению недоступен для этого поля"};
        const bool numeric = field.Numeric();
        if (number && !numeric)
            throw FilterError{"Условие по числу доступно только для числа"};
        if (money && field.Kind != FieldKind::Money)
            throw FilterError{"Условие по сумме доступно только для суммы"};
        if (numeric && filter.values.has_value())
            throw FilterError{"Для числа укажите условие или заполненность"};
        if (filter.values.has_value())
            for (const auto& value : filter.values.value())
                ValidateValue(field, value);
        if (exclude.has_value() && filter.field == exclude.value())
            continue;
        if (filter.values.has_value())
            WhereFieldValues(builder, field, filter.values.value());
        if (filter.query.has_value())
            WhereSearch(builder, field, filter.query);
        if constexpr (requires { filter.number; })
            if (filter.number.has_value())
                WhereNumber(builder, field, filter.number.value());
        if constexpr (requires { filter.money; })
            if (filter.money.has_value())
                WhereMoney(builder, fields, field, filter.money.value());
        if (filter.empty.has_value()) {
            const auto match = field.MatchSql();
            builder.WhereEmpty(
                FieldDefinition{.Name = field.Name, .Expression = match, .Type = field.ValueType()},
                filter.empty.value(), field.Kind == FieldKind::Set);
        }
        const Field<userver::utils::datetime::Date> date_field{field.Name, field.Column};
        builder.WhereAtLeast(date_field, filter.date_from);
        builder.WhereAtMost(date_field, filter.date_to);
    }
}

inline BuiltQuery BuildValues(QueryBuilder builder, const pg::Query& selection,
    const RegistryField& field, const std::optional<std::string>& search,
    const std::optional<std::string>& after, int limit, std::string_view value_source = {}) {
    if (field.Kind == FieldKind::Date)
        throw FilterError{"Для даты используйте диапазон"};
    if (field.Numeric())
        throw FilterError{"Для числа используйте условие"};
    if (after.has_value()) {
        if (field.Kind == FieldKind::Ref && after->empty())
            throw FilterError{"Некорректный идентификатор"};
        ValidateValue(field, after.value());
    }
    const bool set = field.Kind == FieldKind::Set;
    const std::string key = set ? "registry_value.value COLLATE \"C\"" : field.MatchSql();
    const std::string label = set ? "registry_value.value" : std::string{field.LabelSql()};
    const std::string join = set
        ? "CROSS JOIN LATERAL unnest(" + std::string{field.Column} + ") AS registry_value(value)"
        : "";
    // NULL и пустая строка имеют одно отображение «Не заполнено».
    const auto search_expression = set
        ? RegistryField::Folded("COALESCE(registry_value.value, '')", "\"C\"")
        : field.SearchSql();
    builder.WhereContains(Field<std::string>{"facet_query", search_expression}, search);
    return std::move(builder).BuildValues(selection, key, label, join, after, limit,
        set ? SqlType::Text : field.ValueType(), value_source);
}

struct ValueRow {
    std::string Value;
    std::string Label;
};

// Запрос читает на одну строку больше, чтобы определить наличие следующей страницы.
template <typename Result>
void FillFilterValues(Result& result, const std::vector<ValueRow>& rows, std::size_t limit) {
    const auto count = std::min(rows.size(), limit);
    result.values.reserve(count);
    for (std::size_t index = 0; index < count; ++index)
        result.values.push_back({.label = rows[index].Label, .value = rows[index].Value});
    if (count != 0 && rows.size() > count)
        result.next_after = result.values.back().value;
}

template <typename Model> std::vector<Model> DescribeFields(std::span<const RegistryField> fields) {
    std::vector<Model> result;
    for (const auto& field : fields) {
        if (!field.Visible)
            continue;
        Model value;
        value.id = field.Name;
        value.kind =
            ParseEnumScalar(std::string{FilterKindName(field.Filter())}, decltype(value.kind){});
        value.sortable = field.Sortable;
        value.case_insensitive = field.CaseInsensitive();
        if (!field.Lookup.empty())
            value.lookup = field.Lookup;
        if (field.Scale > 0)
            value.scale = field.Scale;
        if constexpr (requires { value.currency_field; })
            if (!field.CurrencyField.empty())
                value.currency_field = field.CurrencyField;
        result.push_back(std::move(value));
    }
    return result;
}
}  // namespace platform::registry
