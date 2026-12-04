#pragma once
#include <optional>
#include <vector>

namespace web_bff::converters {
template <typename Out, typename In>
std::optional<Out> ConvertNumberCondition(const std::optional<In>& value) {
    if (!value.has_value())
        return std::nullopt;
    Out result;
    result.op = ParseEnumScalar(EnumValue(value->op), decltype(result.op){});
    result.value = value->value;
    result.to = value->to;
    return result;
}

template <typename Out, typename In>
std::optional<std::vector<Out>> ConvertRegistryFilters(
    const std::optional<std::vector<In>>& filters) {
    if (!filters.has_value())
        return std::nullopt;
    std::vector<Out> result;
    for (const auto& filter : filters.value()) {
        Out converted{.date_from = filter.date_from,
            .date_to = filter.date_to,
            .empty = filter.empty,
            .field = filter.field,
            .number =
                ConvertNumberCondition<typename decltype(Out::number)::value_type>(filter.number),
            .query = filter.query,
            .values = filter.values};
        if constexpr (requires { filter.money; })
            if (filter.money.has_value()) {
                using Condition = typename decltype(Out::money)::value_type::value_type;
                std::vector<Condition> money;
                for (const auto& condition : filter.money.value())
                    money.push_back({.currency = condition.currency,
                        .number = ConvertNumberCondition<
                            typename decltype(Condition::number)::value_type>(condition.number)});
                converted.money = std::move(money);
            }
        result.push_back(std::move(converted));
    }
    return result;
}

template <typename Out, typename In> Out ConvertRegistryField(const In& field) {
    Out result;
    result.id = field.id;
    result.case_insensitive = field.case_insensitive;
    result.lookup = field.lookup;
    result.scale = field.scale;
    if constexpr (requires { field.currency_field; })
        result.currency_field = field.currency_field;
    result.sortable = field.sortable;
    result.kind = ParseEnumScalar(EnumValue(field.kind), decltype(result.kind){});
    return result;
}

// Курсор реестра между моделями BFF и клиента (общая RegistryCursor).
template <typename Out, typename In> Out ConvertRegistryCursor(const In& value) {
    return Out{.date_value = value.date_value,
        .id = value.id,
        .scope = value.scope,
        .text_value = value.text_value};
}

template <typename Out, typename In>
std::optional<Out> ConvertRegistryCursor(const std::optional<In>& value) {
    if (!value.has_value())
        return std::nullopt;
    return ConvertRegistryCursor<Out>(value.value());
}

// Ответ filter-values сервиса в модель BFF (общая RegistryFilterValues).
template <typename Out, typename In> Out ConvertFilterValues(const In& response) {
    Out result;
    result.next_after = response.next_after;
    for (const auto& field : response.fields)
        result.fields.push_back(
            ConvertRegistryField<typename decltype(result.fields)::value_type>(field));
    for (const auto& value : response.values)
        result.values.push_back({.label = value.label, .value = value.value});
    return result;
}
}  // namespace web_bff::converters
