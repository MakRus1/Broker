#pragma once
#include <openapi/models.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace organizations {
// Каталог прав складывается из каталогов сервисов. Деплой сервиса заменяет только его права:
// отсутствующее право помечается удалённым и перестаёт действовать, назначения остаются
// до фоновой очистки.
class PermissionCatalogComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "organizations-permission-catalog";
    PermissionCatalogComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::PermissionCatalogResult Sync(const models::PermissionCatalogSyncRequest&) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace organizations

template <>
inline constexpr bool userver::components::kHasValidate<organizations::PermissionCatalogComponent> =
    true;
