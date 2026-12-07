#pragma once
#include <boost/uuid/uuid.hpp>
#include <string>
#include <vector>

namespace organizations::models {
// Пара переименования: прежний код права и новый.
struct PermissionReplacementRow {
    std::string OldCode;
    std::string NewCode;
};

// Область уже известного права.
struct PermissionScopeRow {
    std::string Code;
    std::string Scope;
};

// Право роли, которое не действует из-за невыполненных зависимостей.
struct IncompleteRoleRow {
    boost::uuids::uuid Organization;
    std::string Role;
    std::string Permission;
    std::vector<std::string> Missing;
};
}  // namespace organizations::models
