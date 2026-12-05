#include <components/permission_cleanup.hpp>
#include <configs/keys.hpp>
#include <converters/organizations.hpp>
#include <domain/audit.hpp>
#include <models/role_cleanup_row.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/audit/audit.hpp>
#include <storage/journal_keys.hpp>
#include <userver/components/component_config.hpp>
#include <userver/components/component_context.hpp>
#include <userver/dynamic_config/storage/component.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/testsuite/testsuite_support.hpp>
#include <userver/yaml_config/merge_schemas.hpp>

namespace organizations {
namespace {
namespace pg = userver::storages::postgres;

// Автор записей истории, которые делает очистка, а не пользователь.
const platform::auth::Identity kCleanupActor{
    .Issuer = "broker",
    .Subject = "permission-cleanup",
    .DisplayName = "Очистка удалённых прав",
};
}  // namespace

PermissionCleanup::PermissionCleanup(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      configs_(context.FindComponent<userver::components::DynamicConfig>().GetSource()),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-organizations")
                   .GetCluster()),
      registration_(
          context.FindComponent<userver::components::TestsuiteSupport>().GetPeriodicTaskControl(),
          std::string{kName}, task_) {
    task_.Start(std::string{kName}, std::chrono::hours{1}, [this] { Cleanup(); });
}

PermissionCleanup::~PermissionCleanup() {
    task_.Stop();
}

void PermissionCleanup::Cleanup() {
    const auto settings = configs_.GetSnapshot().Get(configs::PERMISSION_CLEANUP);
    if (settings.RetentionDays == 0)
        return;

    // Блокировка каталога не даёт синхронизации вернуть право, пока его убирают из назначений.
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    transaction.Execute(sql::kLockPermissionCatalog);
    const auto codes = transaction.Execute(sql::kListExpiredPermissions, settings.RetentionDays)
                           .AsContainer<std::vector<std::string>>();
    if (codes.empty()) {
        transaction.Rollback();
        return;
    }

    userver::formats::json::ValueBuilder request;
    request["removed_permissions"] = codes;
    const auto document = request.ExtractValue();
    const auto roles = transaction.Execute(sql::kRemovePermissionsFromRoles, codes)
                           .AsContainer<std::vector<models::RoleCleanupRow>>(pg::kRowTag);
    for (const auto& row : roles) {
        const auto role = converters::Convert(row.Role);
        platform::audit::Record(transaction, row.Organization, kCleanupActor,
            audit::kRemoveDeletedPermissions,
            storage::GetRoleUid(transaction, row.Organization, role.id), role.revision, document,
            role);
    }
    transaction.Execute(sql::kRemovePermissionsFromPlatformAccess, codes, kCleanupActor.ActorId());
    transaction.Execute(sql::kDeletePermissions, codes);
    transaction.Commit();
}

userver::yaml_config::Schema PermissionCleanup::GetStaticConfigSchema() {
    return userver::yaml_config::MergeSchemas<userver::components::ComponentBase>(R"(
type: object
description: Ежечасная очистка назначений прав, удалённых из каталога
additionalProperties: false
properties: {}
)");
}
}  // namespace organizations
