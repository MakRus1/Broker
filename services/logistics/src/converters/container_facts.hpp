#pragma once
#include <models/pg/container_fact.hpp>
#include <openapi/models.hpp>
#include <vector>

namespace logistics::converters {
inline models::ContainerFact Convert(const models::pg::ContainerFact& row) {
    models::ContainerFact fact;
    fact.container_type_code = row.ContainerType;
    if (row.Ownership.has_value())
        fact.container_ownership =
            models::ParseEnumScalar(row.Ownership.value(), models::ContainerOwnership{});
    fact.quantity = row.Quantity;
    return fact;
}
}  // namespace logistics::converters
