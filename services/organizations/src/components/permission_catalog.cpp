#include <components/permission_catalog.hpp>
#include <converters/permissions.hpp>
#include <functional>
#include <map>
#include <organizations/sql_queries.hpp>
#include <platform/handler_error.hpp>
#include <regex>
#include <set>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace {
using namespace organizations;
namespace pg = userver::storages::postgres;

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
    // До раскатки права только добавляются: старые поды ещё проверяют удаляемые права.
    if (request.remove_missing)
        transaction.Execute(sql::kMarkRemovedPermissions, request.owner, codes);
    transaction.Commit();
    return models::PermissionCatalogResult{.success = true};
}

}  // namespace organizations
