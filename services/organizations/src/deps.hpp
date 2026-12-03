#pragma once
#include <components/access.hpp>
#include <components/members.hpp>
#include <components/organizations.hpp>
#include <components/permission_releases.hpp>
#include <components/registry_defaults.hpp>
#include <components/roles.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace organizations {

struct Deps : manifest::Deps {
    AccessComponent* access;
    MembersComponent* members;
    OrganizationsComponent* organizations;
    PermissionReleasesComponent* permission_releases;
    RegistryDefaultsComponent* registry_defaults;
    RolesComponent* roles;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<AccessComponent>(),
        &component_context.FindComponent<MembersComponent>(),
        &component_context.FindComponent<OrganizationsComponent>(),
        &component_context.FindComponent<PermissionReleasesComponent>(),
        &component_context.FindComponent<RegistryDefaultsComponent>(),
        &component_context.FindComponent<RolesComponent>(),

    };
}

}  // namespace organizations
