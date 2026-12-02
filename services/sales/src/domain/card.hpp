#pragma once
#include <models/errors.hpp>
#include <openapi/models.hpp>
#include <optional>

// Правила карточки работы с клиентом без SQL.
namespace sales::domain {

// Этап карточки должен быть включён в настройках. Отключённый этап остаётся
// допустимым для карточки, которая уже на нём стоит.
inline void RequireStage(const models::SalesSettings& settings, const boost::uuids::uuid& id,
    const std::optional<boost::uuids::uuid>& previous) {
    for (const auto& stage : settings.stages)
        if (stage.id == id && (stage.enabled || previous == id))
            return;
    throw ApiError<400>{"invalid_stage", "Выберите действующий этап продаж"};
}

}  // namespace sales::domain
