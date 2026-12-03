#include <components/settings.hpp>
#include <platform/document_number.hpp>
#include <platform/handler_error.hpp>
#include <set>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text_light.hpp>

namespace {
namespace models = sales::models;
using platform::ApiError;

void ValidateStages(
    const models::UpdateSalesSettingsRequest& request, const models::SalesSettings& previous) {
    std::set<boost::uuids::uuid> ids;
    for (const auto& stage : request.stages) {
        if (!ids.insert(stage.id).second || userver::utils::text::Trim(stage.name).empty())
            throw platform::ApiError<400>{
                "invalid_stage", "Этапы должны иметь уникальные коды и названия"};
    }
    // Отключение сохраняет ссылки и историю существующих карточек.
    for (const auto& stage : previous.stages)
        if (!ids.contains(stage.id))
            throw platform::ApiError<409>{"stage_in_use", "Отключите этап вместо его удаления"};
}

}  // namespace

namespace sales {
namespace pg = userver::storages::postgres;

SettingsComponent::SettingsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

models::SalesSettings SettingsComponent::GetSettings(const boost::uuids::uuid& organization) const {
    return storage::settings::Find(cluster_, organization);
}

models::SalesSettings SettingsComponent::UpdateSettings(
    const models::UpdateSalesSettingsRequest& request) const {
    const auto& value = request;
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    storage::settings::Lock(transaction, value.organization_id);
    const auto previous = storage::settings::Find(transaction, value.organization_id);
    if (previous.revision != value.expected_revision)
        throw platform::ApiError<409>{"revision_conflict", "Настройки изменены. Обновите страницу"};
    ValidateStages(value, previous);
    platform::ValidateNumberTemplate(value.inquiry_number_template);
    const auto saved = storage::settings::Save(transaction, value);
    if (!saved.has_value())
        throw platform::ApiError<409>{"revision_conflict", "Настройки изменены"};
    transaction.Commit();
    return *saved;
}

}  // namespace sales
