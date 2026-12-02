#pragma once
#include <openapi/models.hpp>
#include <userver/formats/json.hpp>

namespace transportations::converters {
using Json = userver::formats::json::Value;

template <typename T> Json Document(const T& value) {
    return userver::formats::json::ValueBuilder(value).ExtractValue();
}

}  // namespace transportations::converters
