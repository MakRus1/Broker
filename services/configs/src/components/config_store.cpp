#include <components/config_store.hpp>

#include <components/draft_policy.hpp>
#include <configs/keys.hpp>
#include <configs/sql_queries.hpp>
#include <string>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

namespace {
namespace pg = userver::storages::postgres;

}  // namespace

namespace configs {
ConfigStore::ConfigStore(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-configs").GetCluster()),
      allow_self_approval_(context.FindComponent<DraftPolicy>().AllowSelfApproval()) {}

Revision ConfigStore::Current() const {
    return cluster_->Execute(pg::ClusterHostType::kMaster, sql::kLastRevision)
        .AsSingleRow<Revision>(pg::kRowTag);
}

Revision ConfigStore::Current(pg::Transaction& transaction) const {
    return transaction.Execute(sql::kLastRevision).AsSingleRow<Revision>(pg::kRowTag);
}

ConfigValues ConfigStore::Values(const std::optional<std::vector<std::string>>& ids) const {
    const auto current = Current();
    userver::formats::json::ValueBuilder values{userver::formats::json::Type::kObject};
    std::optional<std::vector<std::string>> builtin_keys;
    if (ids.has_value()) {
        builtin_keys.emplace();
        for (const auto& id : ids.value()) {
            if (current.Values.HasMember(id))
                values[id] = current.Values[id];
            else
                builtin_keys->push_back(id);
        }
    } else {
        values = userver::formats::json::ValueBuilder{current.Values};
    }
    return {values.ExtractValue(), std::move(builtin_keys), current.Id, current.PublishedAt};
}

Revision ConfigStore::PublishLocked(pg::Transaction& transaction, const Revision& current,
    const platform::configs::Json& values) const {
    // Откат и подтверждение тоже проверяются по текущим схемам.
    for (auto it = values.begin(); it != values.end(); ++it)
        ValidateConfig(it.GetName(), *it);
    const auto published =
        transaction.Execute(sql::kInsertRevision, values).AsSingleRow<Revision>(pg::kRowTag);
    std::vector<std::string> changed;
    for (auto it = values.begin(); it != values.end(); ++it) {
        if (!current.Values.HasMember(it.GetName()) || current.Values[it.GetName()] != *it)
            changed.push_back(it.GetName());
    }
    for (auto it = current.Values.begin(); it != current.Values.end(); ++it) {
        if (!values.HasMember(it.GetName()))
            changed.push_back(it.GetName());
    }
    if (!changed.empty())
        transaction.Execute(sql::kSetConfigVersions, changed, published.Id);
    return published;
}

std::vector<RevisionInfo> ConfigStore::History() const {
    return cluster_->Execute(pg::ClusterHostType::kMaster, sql::kHistory)
        .AsContainer<std::vector<RevisionInfo>>(pg::kRowTag);
}

}  // namespace configs
