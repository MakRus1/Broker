#pragma once
#include <openapi/models.hpp>
#include <optional>
#include <type_traits>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/result_set.hpp>

// Запросы Sales возвращают документ одной JSON-колонкой.
namespace sales::storage {

template <typename Model>
std::optional<Model> OptionalJsonRow(const userver::storages::postgres::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        return std::nullopt;
    return models::ParseModelJson(*row, std::type_identity<Model>{});
}

}  // namespace sales::storage
