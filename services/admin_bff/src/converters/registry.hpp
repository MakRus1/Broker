#pragma once
#include <optional>

namespace admin_bff::converters {
template <typename Target, typename Source>
std::optional<Target> ConvertRegistryCursor(const std::optional<Source>& value) {
    if (!value.has_value())
        return std::nullopt;
    return Target{.id = value.value().id,
        .scope = value.value().scope,
        .text_value = value.value().text_value};
}
}  // namespace admin_bff::converters
