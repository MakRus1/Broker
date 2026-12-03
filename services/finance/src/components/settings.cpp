#include <components/settings.hpp>
#include <domain/money.hpp>
#include <limits>
#include <platform/document_number.hpp>
#include <platform/handler_error.hpp>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace finance {
namespace pg = userver::storages::postgres;

SettingsComponent::SettingsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::FinanceSettings SettingsComponent::GetSettings(
    const boost::uuids::uuid& organization) const {
    return storage::settings::Find(cluster_, organization);
}

models::FinanceSettings SettingsComponent::UpdateSettings(
    const models::UpdateFinanceSettingsRequest& request) const {
    const auto& body = request;
    domain::ValidateCurrency(body.reporting_currency);
    platform::ValidateNumberTemplate(body.outgoing_number_template, 100);
    platform::ValidateNumberTemplate(body.incoming_number_template, 100);
    if (body.expected_revision < 0 ||
        body.expected_revision == std::numeric_limits<std::int64_t>::max())
        throw platform::ApiError<400>{"invalid_revision", "Некорректная редакция настроек"};
    const auto saved = storage::settings::Save(cluster_, body);
    if (!saved.has_value())
        throw platform::ApiError<409>{"revision_conflict", "Настройки изменены. Обновите форму"};
    return *saved;
}

}  // namespace finance
