#include <audit/actions.hpp>
#include <components/financial_labels.hpp>
#include <converters/financial_label.hpp>
#include <converters/financial_label_input.hpp>
#include <limits>
#include <models/pg/financial_label_raw.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry_read.hpp>
#include <registry/financial_label_query.hpp>
#include <storage/financial_labels.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text_light.hpp>

namespace finance {
namespace pg = userver::storages::postgres;

FinancialLabelsComponent::FinancialLabelsComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::FinancialLabelFilterValuesResult FinancialLabelsComponent::GetFinancialLabelFilterValues(
    const boost::uuids::uuid& organization,
    const models::FinancialLabelFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::FinancialLabelFilterValuesResult>(
        cluster_, registry_query::labels::kRegistry, request, organization);
}

models::FinancialLabel FinancialLabelsComponent::SaveFinancialLabel(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::SaveFinancialLabelRequest& request) const {
    const auto value = converters::ToFinancialLabel(request);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto saved = request.expected_revision == 0
        ? storage::financial_labels::Create(transaction, organization, value)
        : storage::financial_labels::Update(
              transaction, organization, value, request.expected_revision);
    if (!saved.has_value())
        throw platform::ApiError<409>{"revision_conflict", "Метка изменена. Обновите карточку"};
    const auto result = converters::Convert(*saved);
    platform::audit::Record(transaction, organization, identity,
        request.expected_revision == 0 ? audit::kCreateFinancialLabel
                                       : audit::kUpdateFinancialLabel,
        result.id, result.revision, request, result);
    transaction.Commit();
    return result;
}

models::FinancialLabel FinancialLabelsComponent::FindFinancialLabel(
    const boost::uuids::uuid& organization, const models::GetFinancialLabelRequest& request) const {
    const auto label = storage::financial_labels::Find(cluster_, organization, request.id);
    if (!label.has_value())
        throw platform::ApiError<404>{"not_found", "Финансовая метка не найдена"};
    return converters::Convert(*label);
}

models::FinancialLabelListResult FinancialLabelsComponent::ListFinancialLabels(
    const boost::uuids::uuid& organization,
    const models::ListFinancialLabelsRequest& request) const {
    const auto page = platform::registry::ReadPage<models::FinancialLabelRegistryRow>(cluster_,
        registry_query::labels::kRegistry, request, organization,
        [](const auto& row) { return row.Label.Id; });
    return models::FinancialLabelListResult{
        .items = converters::Convert(page.Rows), .next_cursor = page.NextCursor};
}
}  // namespace finance
