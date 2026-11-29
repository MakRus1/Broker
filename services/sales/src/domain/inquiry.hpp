#pragma once
#include <models/errors.hpp>
#include <openapi/models.hpp>

// Правила входящего запроса без SQL.
namespace sales::domain {

// Запрос, переданный в создание поставки, больше не меняется: ни сам, ни его
// предложения и запросы ставок.
inline void RequireEditable(const models::Inquiry& inquiry) {
    if (inquiry.converting || inquiry.shipment_id)
        throw ApiError<409>{"conversion_started", "Запрос уже передан в поставку"};
}

}  // namespace sales::domain
