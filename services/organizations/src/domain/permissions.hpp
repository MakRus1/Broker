#pragma once
#include <algorithm>
#include <models/permission_row.hpp>
#include <platform/handler_error.hpp>
#include <set>
#include <string>
#include <vector>

namespace organizations::domain {
// previous — права, уже выданные раньше: их можно сохранить, даже если разрешение выведено
// из каталога.
inline void ValidatePermissions(const std::vector<models::PermissionRow>& catalog,
    const std::vector<std::string>& permissions, const std::vector<std::string>& previous = {}) {
    std::set<std::string> selected;
    for (const auto& code : permissions) {
        if (!selected.insert(code).second ||
            (std::none_of(
                 catalog.begin(), catalog.end(), [&](const auto& row) { return row.Id == code; }) &&
                std::find(previous.begin(), previous.end(), code) == previous.end()))
            throw platform::ApiError<400>{
                "invalid_permission", "Неизвестное, неактивное или повторяющееся разрешение"};
    }
    for (const auto& row : catalog)
        if (selected.contains(row.Id))
            for (const auto& dependency : row.Requires)
                if (!selected.contains(dependency))
                    throw platform::ApiError<400>{"read_permission_required",
                        "Не включено зависимое разрешение: " + dependency};
}
}  // namespace organizations::domain
