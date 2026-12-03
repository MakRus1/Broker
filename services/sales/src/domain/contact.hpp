#pragma once
#include <optional>
#include <platform/handler_error.hpp>
#include <string>
#include <userver/utils/datetime/date.hpp>

// Правила контакта с клиентом без SQL.
namespace sales::domain {

// Результат общения не пустой; следующее действие, если указано, не пустое и со сроком.
inline void ValidateContact(const std::string& result,
    const std::optional<std::string>& next_action,
    const std::optional<userver::utils::datetime::Date>& next_action_date) {
    if (result.find_first_not_of(" \t\r\n") == std::string::npos ||
        (next_action && next_action->find_first_not_of(" \t\r\n") == std::string::npos))
        throw platform::ApiError<400>{
            "empty_contact", "Укажите результат общения и непустое следующее действие"};
    if (next_action.has_value() != next_action_date.has_value())
        throw platform::ApiError<400>{
            "invalid_next_action", "Укажите следующее действие вместе со сроком"};
}

}  // namespace sales::domain
