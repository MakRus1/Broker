#pragma once
#include <platform/configs/runtime.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/testsuite/periodic_task_control.hpp>
#include <userver/utils/periodic_task.hpp>

namespace organizations {
// Убирает из ролей и платформенных назначений права, удалённые из каталога дольше
// PERMISSION_CLEANUP.retention_days дней назад, и затем удаляет их из каталога.
class PermissionCleanup final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "permission-cleanup";
    PermissionCleanup(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    ~PermissionCleanup() override;
    static userver::yaml_config::Schema GetStaticConfigSchema();

  private:
    void Cleanup();
    platform::configs::Source configs_;
    userver::storages::postgres::ClusterPtr cluster_;
    userver::utils::PeriodicTask task_;
    userver::testsuite::PeriodicTaskRegistrationHolder registration_;
};
}  // namespace organizations

template <>
inline constexpr bool userver::components::kHasValidate<organizations::PermissionCleanup> = true;
