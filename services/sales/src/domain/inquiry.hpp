#pragma once
#include <openapi/models.hpp>
#include <optional>
#include <platform/handler_error.hpp>

// Правила входящего запроса без SQL.
namespace sales::domain {

// Запрос, переданный в создание поставки, больше не меняется: ни сам, ни его
// предложения и запросы ставок.
void RequireEditable(const models::Inquiry& inquiry);

// Проверяет сохранение запроса: маршрут, позиции контейнеров, даты, груз и переход
// из текущего состояния previous (nullopt — запрос новый).
void ValidateSave(
    const models::SaveInquiryRequest& request, const std::optional<models::Inquiry>& previous);

}  // namespace sales::domain
