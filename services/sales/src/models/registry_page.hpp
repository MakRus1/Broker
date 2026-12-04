#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>

namespace sales::models {
template <typename Item> struct RegistryPage {
    std::vector<Item> items;
    std::optional<SalesRegistryCursor> next_cursor;
};

}  // namespace sales::models
