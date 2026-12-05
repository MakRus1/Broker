#pragma once
#include <clients/organizations/client.hpp>
#include <openapi/models.hpp>

namespace web_bff::converters {
inline models::RegistryDefault Convert(
    const clients::organizations::models::RegistryDefault& value) {
    return {.registry = value.registry,
        .revision = value.revision,
        .role = value.role,
        .value = value.value};
}

inline models::RegistryRole Convert(const clients::organizations::models::RegistryRole& value) {
    return {.id = value.id, .name = value.name};
}
}  // namespace web_bff::converters
