#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/pg/organization_role_raw.hpp>

namespace organizations::models {
// Роль, из которой очистка убрала удалённые права.
struct RoleCleanupRow {
    boost::uuids::uuid Organization;
    pg::OrganizationRoleRaw Role;
};
}  // namespace organizations::models
