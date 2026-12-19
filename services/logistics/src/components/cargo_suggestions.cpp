#include <components/cargo_suggestions.hpp>
#include <storage/cargo_suggestions.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text.hpp>

namespace logistics {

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
    return storage::cargo_suggestions::Find(
        *cluster_, organization, customer, userver::utils::text::ToLower(query));
}

bool CargoSuggestionsComponent::RemoveSuggestion(const boost::uuids::uuid& organization,
    const boost::uuids::uuid& customer, const std::string& value) const {
    return storage::cargo_suggestions::Remove(*cluster_, organization, customer, value);
}
}  // namespace logistics
