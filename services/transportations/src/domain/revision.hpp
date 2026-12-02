#pragma once
#include <cstdint>
#include <models/errors.hpp>

namespace transportations::domain {
inline void CheckRevision(std::int64_t actual, std::int64_t expected) {
    if (actual != expected)
        throw RevisionConflict{};
}
}  // namespace transportations::domain
