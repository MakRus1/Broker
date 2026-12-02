#pragma once
#include <userver/formats/json.hpp>

namespace shipments::converters {
using Json = userver::formats::json::Value;

// Модель в JSON: снимок для журнала, повторов и событий.

template <typename T> Json Document(const T& value) {
    return userver::formats::json::ValueBuilder(value).ExtractValue();
}

}  // namespace shipments::converters
