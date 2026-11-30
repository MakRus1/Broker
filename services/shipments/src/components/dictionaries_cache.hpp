#pragma once
#include <models/pg/shipment_dictionary_value.hpp>
#include <string_view>
#include <userver/cache/caching_component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <vector>

namespace shipments {
using ShipmentDictionaryValues = std::vector<models::pg::ShipmentDictionaryValue>;

// Справочники поставки в памяти. Таблица меняется миграциями, а не пользователями,
// поэтому сценарии записи проверяют коды по кешу, а не читают её в каждой транзакции.
class DictionariesCache final
    : public userver::components::CachingComponentBase<ShipmentDictionaryValues> {
  public:
    static constexpr std::string_view kName = "shipment-dictionaries-cache";
    DictionariesCache(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    ~DictionariesCache() override;
    static userver::yaml_config::Schema GetStaticConfigSchema();

  private:
    void Update(userver::cache::UpdateType type,
        const std::chrono::system_clock::time_point& last_update,
        const std::chrono::system_clock::time_point& now,
        userver::cache::UpdateStatisticsScope& stats_scope) override;

    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace shipments

template <>
inline constexpr bool userver::components::kHasValidate<shipments::DictionariesCache> = true;
