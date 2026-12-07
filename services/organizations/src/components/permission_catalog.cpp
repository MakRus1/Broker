#include <boost/uuid/uuid_io.hpp>
#include <components/permission_catalog.hpp>
#include <converters/organizations.hpp>
#include <converters/permissions.hpp>
#include <domain/audit.hpp>
#include <functional>
#include <map>
#include <models/permission_catalog_rows.hpp>
#include <models/role_cleanup_row.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/audit/audit.hpp>
#include <platform/handler_error.hpp>
#include <regex>
#include <set>
#include <storage/journal_keys.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace {
using namespace organizations;
namespace pg = userver::storages::postgres;

// Автор записей истории, которые делает перенос переименованных прав, а не пользователь.
const platform::auth::Identity kReplacementActor{
    .Issuer = "broker",
    .Subject = "permission-replacement",
    .DisplayName = "Переименование прав",
};

bool Blank(const std::string& value) {
    return value.find_first_not_of(" \t\r\n") == std::string::npos;
}

// Зависимости внутри каталога сервиса проверяются полностью. Зависимости от прав других
// сервисов проверяет CI по всем каталогам: их сервис может быть ещё не выкачен.
void ValidateCatalog(const std::vector<models::CatalogPermission>& permissions) {
    static const std::regex code_pattern{"[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*"};
    std::map<std::string, const models::CatalogPermission*> catalog;
    for (const auto& entry : permissions) {
        if (!std::regex_match(entry.code, code_pattern) || Blank(entry.name) ||
            Blank(entry.group) || !catalog.emplace(entry.code, &entry).second)
            throw platform::ApiError<400>{
                "invalid_permission_catalog", "Некорректное или повторяющееся право"};
        const std::set<std::string> dependencies{
            entry.dependencies.begin(), entry.dependencies.end()};
        if (dependencies.size() != entry.dependencies.size() || dependencies.contains(entry.code))
            throw platform::ApiError<400>{
                "invalid_permission_dependencies", "Некорректные зависимости права"};
    }

    std::set<std::string> visiting;
    std::set<std::string> visited;
    const std::function<void(const std::string&)> visit = [&](const std::string& code) {
        if (visited.contains(code))
            return;
        if (!visiting.insert(code).second)
            throw platform::ApiError<400>{
                "invalid_permission_dependencies", "Цикл зависимостей прав"};
        const auto& entry = *catalog.at(code);
        for (const auto& dependency : entry.dependencies) {
            const auto found = catalog.find(dependency);
            if (!std::regex_match(dependency, code_pattern))
                throw platform::ApiError<400>{
                    "invalid_permission_dependencies", "Некорректные зависимости права"};
            if (found == catalog.end())
                continue;
            if (found->second->scope != entry.scope)
                throw platform::ApiError<400>{
                    "invalid_permission_dependencies", "Несовместимая область зависимости"};
            visit(dependency);
        }
        visiting.erase(code);
        visited.insert(code);
    };
    for (const auto& [code, entry] : catalog)
        visit(code);

    // Прежний код переименованного права больше не объявлен в этом каталоге.
    for (const auto& entry : permissions) {
        const std::set<std::string> replaces{entry.replaces.begin(), entry.replaces.end()};
        if (replaces.size() != entry.replaces.size())
            throw platform::ApiError<400>{
                "invalid_permission_replaces", "Повторяющийся прежний код права"};
        for (const auto& old : entry.replaces)
            if (!std::regex_match(old, code_pattern) || catalog.contains(old))
                throw platform::ApiError<400>{
                    "invalid_permission_replaces", "Некорректный прежний код права: " + old};
    }
}

// Роли и платформенные назначения с прежним кодом получают новый. Каждая пара переносится
// один раз: право, которое администратор потом снял, повторный деплой не вернёт.
void ApplyReplacements(
    pg::Transaction& transaction, const std::vector<models::CatalogPermission>& permissions) {
    std::vector<std::string> old_codes;
    std::vector<std::string> new_codes;
    std::map<std::string, std::string> scopes;
    for (const auto& entry : permissions)
        for (const auto& old : entry.replaces) {
            old_codes.push_back(old);
            new_codes.push_back(entry.code);
            scopes.emplace(entry.code, std::string{EnumValue(entry.scope)});
        }
    if (old_codes.empty())
        return;

    // Право нельзя переименовать в право другой области: назначения разных областей
    // хранятся отдельно.
    const auto known = transaction.Execute(sql::kGetPermissionScopes, old_codes)
                           .AsContainer<std::vector<models::PermissionScopeRow>>(pg::kRowTag);
    for (std::size_t i = 0; i < old_codes.size(); ++i)
        for (const auto& row : known)
            if (row.Code == old_codes[i] && row.Scope != scopes.at(new_codes[i]))
                throw platform::ApiError<400>{"invalid_permission_replaces",
                    "Область права " + new_codes[i] + " отличается от " + row.Code};

    const auto pending =
        transaction.Execute(sql::kRecordPermissionReplacements, old_codes, new_codes)
            .AsContainer<std::vector<models::PermissionReplacementRow>>(pg::kRowTag);
    if (pending.empty())
        return;
    std::vector<std::string> pending_old;
    std::vector<std::string> pending_new;
    userver::formats::json::ValueBuilder document;
    for (const auto& row : pending) {
        pending_old.push_back(row.OldCode);
        pending_new.push_back(row.NewCode);
        document["replaced_permissions"][row.OldCode] = row.NewCode;
    }
    const auto request = document.ExtractValue();

    const auto roles = transaction.Execute(sql::kAddReplacementsToRoles, pending_old, pending_new)
                           .AsContainer<std::vector<models::RoleCleanupRow>>(pg::kRowTag);
    for (const auto& row : roles) {
        const auto role = converters::Convert(row.Role);
        platform::audit::Record(transaction, row.Organization, kReplacementActor,
            audit::kReplacePermissions, storage::GetRoleUid(transaction, row.Organization, role.id),
            role.revision, request, role);
    }
    transaction.Execute(sql::kAddReplacementsToPlatformAccess, pending_old, pending_new,
        kReplacementActor.ActorId());
}
}  // namespace

namespace organizations {

PermissionCatalogComponent::PermissionCatalogComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-organizations")
                   .GetCluster()) {}

models::PermissionCatalogResult PermissionCatalogComponent::Sync(
    const models::PermissionCatalogSyncRequest& request) const {
    ValidateCatalog(request.permissions);
    std::vector<std::string> codes;
    for (const auto& entry : request.permissions)
        codes.push_back(entry.code);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    transaction.Execute(sql::kLockPermissionCatalog);
    transaction.Execute(
        sql::kUpsertPermissions, request.owner, converters::Convert(request.permissions));
    ApplyReplacements(transaction, request.permissions);
    // До раскатки права только добавляются: старые поды ещё проверяют удаляемые права.
    if (request.remove_missing)
        transaction.Execute(sql::kMarkRemovedPermissions, request.owner, codes);
    const auto incomplete = transaction.Execute(sql::kListIncompleteRoles, request.owner)
                                .AsContainer<std::vector<models::IncompleteRoleRow>>(pg::kRowTag);
    transaction.Commit();

    std::vector<models::IncompleteRole> roles;
    for (const auto& row : incomplete) {
        models::IncompleteRole role;
        role.organization_id = boost::uuids::to_string(row.Organization);
        role.role_id = row.Role;
        role.permission = row.Permission;
        role.missing = row.Missing;
        roles.push_back(std::move(role));
    }
    models::PermissionCatalogResult result;
    result.incomplete_roles = std::move(roles);
    result.success = true;
    return result;
}

}  // namespace organizations
