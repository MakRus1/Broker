#include <components/dictionaries_cache.hpp>
#include <shipments/sql_queries.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/yaml_config/merge_schemas.hpp>

namespace shipments {
namespace pg = userver::storages::postgres;

DictionariesCache::DictionariesCache(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : CachingComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-shipments").GetCluster()) {
    StartPeriodicUpdates();
}

DictionariesCache::~DictionariesCache() {
    StopPeriodicUpdates();
}

void DictionariesCache::Update(userver::cache::UpdateType,
    const std::chrono::system_clock::time_point&, const std::chrono::system_clock::time_point&,
    userver::cache::UpdateStatisticsScope& stats_scope) {
    auto values = cluster_->Execute(pg::ClusterHostType::kMaster, sql::kListShipmentDictionaries)
                      .AsContainer<ShipmentDictionaryValues>();
    stats_scope.Finish(values.size());
    Set(std::move(values));
}

userver::yaml_config::Schema DictionariesCache::GetStaticConfigSchema() {
    return userver::yaml_config::MergeSchemas<
        userver::components::CachingComponentBase<ShipmentDictionaryValues>>(R"(
type: object
description: Справочники поставки в памяти
additionalProperties: false
properties: {}
)");
}
}  // namespace shipments
