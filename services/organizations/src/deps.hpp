#pragma once
#include <components/access.hpp>
#include <components/members.hpp>
#include <components/organizations.hpp>
#include <components/permission_catalog.hpp>
#include <components/registry_defaults.hpp>
#include <components/roles.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace organizations {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    AccessComponent* access;
    MembersComponent* members;
    OrganizationsComponent* organizations;
    PermissionCatalogComponent* permission_catalog;
    RegistryDefaultsComponent* registry_defaults;
    RolesComponent* roles;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .access = &component_context.FindComponent<AccessComponent>(),
            .members = &component_context.FindComponent<MembersComponent>(),
            .organizations = &component_context.FindComponent<OrganizationsComponent>(),
            .permission_catalog = &component_context.FindComponent<PermissionCatalogComponent>(),
            .registry_defaults = &component_context.FindComponent<RegistryDefaultsComponent>(),
            .roles = &component_context.FindComponent<RolesComponent>(),
        });
}

}  // namespace organizations
