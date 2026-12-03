#include <components/numbering.hpp>
#include <limits>
#include <platform/document_number.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <storage/numbering.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace contracts {

NumberingComponent::NumberingComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      organizations_(context.FindComponent<clients::organizations::Component>().GetClient()),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-contracts").GetCluster()) {
}

void NumberingComponent::RequireAdministrator(
    const boost::uuids::uuid& organization, std::string_view token) const {
    try {
        organizations_.ApiOrganizationsAdministrationCheck(
            {.body = {.organization_id = organization}}, token);
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{"forbidden", "Нет права управления организацией"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{"organization_not_found", "Организация не найдена"};
    }
}

models::ContractNumbering NumberingComponent::GetNumbering(
    const boost::uuids::uuid& organization) const {
    return storage::numbering::Find(cluster_, organization);
}

models::ContractNumbering NumberingComponent::SaveNumbering(
    const models::UpdateContractNumberingRequest& body) const {
    platform::ValidateNumberTemplate(body.number_template);
    if (body.expected_revision < 0 ||
        body.expected_revision == std::numeric_limits<std::int64_t>::max())
        throw platform::ApiError<400>{"invalid_revision", "Некорректная редакция настроек"};
    auto result = storage::numbering::Save(cluster_, body);
    if (!result.has_value())
        throw platform::ApiError<409>{"revision_conflict", "Настройки изменены. Обновите форму"};
    return std::move(*result);
}
}  // namespace contracts
