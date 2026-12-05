#include <components/cargo_suggestions.hpp>
#include <logistics/sql_queries.hpp>
#include <platform/handler_error.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/text.hpp>

namespace logistics {
namespace pg = userver::storages::postgres;

CargoSuggestionsComponent::CargoSuggestionsComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-logistics").GetCluster()) {
}

std::vector<std::string> CargoSuggestionsComponent::FindSuggestions(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& customer,
    const std::string& query) const {
    return cluster_
        ->Execute(pg::ClusterHostType::kSlave, sql::kListCargoSuggestions, organization, customer,
            userver::utils::text::ToLower(query))
        .AsContainer<std::vector<std::string>>();
}

bool CargoSuggestionsComponent::RemoveSuggestion(const boost::uuids::uuid& organization,
    const boost::uuids::uuid& customer, const std::string& value) const {
    const auto rows = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kRemoveCargoSuggestion, organization, customer, value);
    return !rows.IsEmpty();
}
}  // namespace logistics
