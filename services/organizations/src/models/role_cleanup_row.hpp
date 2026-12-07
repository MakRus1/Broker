#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/pg/organization_role_raw.hpp>

namespace organizations::models {
// Роль, которую изменил каталог прав: очистка удалённых прав или перенос переименованных.
struct RoleCleanupRow {
    boost::uuids::uuid Organization;
    pg::OrganizationRoleRaw Role;
};
}  // namespace organizations::models
