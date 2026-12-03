#include <audit/actions.hpp>
#include <components/roles.hpp>
#include <converters/organizations.hpp>
#include <converters/permissions.hpp>
#include <domain/access.hpp>
#include <domain/permissions.hpp>
#include <models/pg/organization_role_raw.hpp>
#include <platform/audit/audit.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <storage/access.hpp>
#include <storage/journal_keys.hpp>
#include <storage/permissions.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/utils/text.hpp>

namespace organizations {
namespace pg = userver::storages::postgres;
using converters::Convert;
using converters::ConvertRows;

RolesComponent::RolesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-organizations")
                   .GetCluster()) {}

models::RolesListResult RolesComponent::ListRoles(
    const models::OrganizationIdentity& request, const platform::auth::Identity& identity) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    domain::RequireAdministrator(identity,
        storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
    const auto roles = ConvertRows<models::pg::OrganizationRoleRaw>(
        transaction.Execute(sql::kListRoles, request.organization_id));
    const auto permissions = converters::Convert(storage::ListPermissions(transaction));

    transaction.Commit();
    return models::RolesListResult{.items = roles, .permissions = permissions};
}

models::OrganizationRoleResult RolesComponent::CreateRole(
    const models::RolesCreateRequest& request, const platform::auth::Identity& identity) const {
    try {
        const auto name = userver::utils::text::Trim(request.name);
        if (name.empty())
            throw platform::ApiError<400>{"empty_role_name", "Укажите название роли"};

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        domain::RequireAdministrator(identity,
            storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
        domain::ValidatePermissions(storage::ListPermissions(transaction), request.permissions);
        const models::pg::OrganizationRoleRaw value{
            request.id, name, request.description, request.permissions, 1};
        const auto role =
            Convert(transaction.Execute(sql::kCreateRole, request.organization_id, value)
                        .AsSingleRow<models::pg::OrganizationRoleRaw>());
        platform::audit::Record(transaction, request.organization_id, identity, audit::kCreateRole,
            storage::GetRoleUid(transaction, request.organization_id, role.id), role.revision,
            request, role);

        transaction.Commit();
        return models::OrganizationRoleResult{.role = role};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw platform::ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}

models::OrganizationRoleResult RolesComponent::UpdateRole(
    const models::RolesUpdateRequest& request, const platform::auth::Identity& identity) const {
    try {
        const auto name = userver::utils::text::Trim(request.name);
        if (name.empty())
            throw platform::ApiError<400>{"empty_role_name", "Укажите название роли"};

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        storage::LockOrganization(transaction, request.organization_id);
        domain::RequireAdministrator(identity,
            storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
        const auto previous = storage::GetRole(transaction, request.organization_id, request.id);
        domain::ValidatePermissions(
            storage::ListPermissions(transaction), request.permissions, previous.Permissions);
        if (previous.Revision != request.expected_revision)
            throw platform::ApiError<409>{"revision_conflict", "Роль уже изменена"};
        if (transaction.Execute(sql::kCountRoleMembers, request.organization_id, request.id)
                    .AsSingleRow<std::int64_t>() > 0 &&
            domain::ManagesOrganization(previous.Permissions) &&
            !domain::ManagesOrganization(request.permissions) &&
            transaction
                    .Execute(
                        sql::kCountAdministratorsExceptRole, request.organization_id, request.id)
                    .AsSingleRow<std::int64_t>() == 0)
            throw platform::ApiError<409>{"last_administrator",
                "Нельзя убрать управление у последнего администратора организации"};
        const models::pg::OrganizationRoleRaw value{
            request.id, name, request.description, request.permissions, 1};
        const auto role =
            Convert(transaction.Execute(sql::kUpdateRole, request.organization_id, value)
                        .AsSingleRow<models::pg::OrganizationRoleRaw>());
        platform::audit::Record(transaction, request.organization_id, identity, audit::kUpdateRole,
            storage::GetRoleUid(transaction, request.organization_id, role.id), role.revision,
            request, role);

        transaction.Commit();
        return models::OrganizationRoleResult{.role = role};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw platform::ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}
}  // namespace organizations
