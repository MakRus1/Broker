#pragma once
#include <cstdint>
#include <models/errors.hpp>

namespace logistics::domain {
// Ожидаемая редакция совпадает с текущей, иначе 409 revision_conflict.
inline void CheckRevision(std::int64_t actual, std::int64_t expected) {
    if (actual != expected)
        throw RevisionConflict{};
}
}  // namespace logistics::domain
