#include <components/financial_labels.hpp>
#include <converters/financial_label.hpp>
#include <converters/financial_label_input.hpp>
#include <finance/sql_queries.hpp>
#include <limits>
#include <models/errors.hpp>
#include <models/pg/financial_label_raw.hpp>
#include <platform/auth/identity.hpp>
#include <platform/registry_read.hpp>
#include <registry/financial_label_query.hpp>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json/value_builder.hpp>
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
    try {
        models::FinancialLabelFilterValuesResult result;
        result.fields = platform::registry::DescribeFields<models::RegistryField>(
            registry_query::labels::registry_fields::kFields);
        if (!request.field.has_value())
            return result;
        const auto query = platform::registry::BuildFilterValues(
            registry_query::labels::kRegistry, request, organization);
        const auto rows =
            cluster_->Execute(pg::ClusterHostType::kMaster, query.Statement, query.Parameters)
                .AsContainer<std::vector<platform::registry::ValueRow>>(pg::kRowTag);
        platform::registry::FillFilterValues(result, rows, request.limit);
        return result;
    } catch (const platform::registry::FilterError& error) {
        throw ApiError<400>{"invalid_filter", error.what()};
    }
}

models::FinancialLabel FinancialLabelsComponent::SaveFinancialLabel(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::SaveFinancialLabelRequest& request) const {
    const auto value = converters::ToFinancialLabel(request);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto rows = request.expected_revision == 0
        ? transaction.Execute(sql::kCreateFinancialLabel, organization, value)
        : transaction.Execute(
              sql::kUpdateFinancialLabel, organization, value, request.expected_revision);
    if (rows.IsEmpty())
        throw ApiError<409>{"revision_conflict", "Метка изменена. Обновите карточку"};
    const auto result = converters::Convert(rows.AsSingleRow<models::pg::FinancialLabelRaw>());
    storage::history::Write(transaction, storage::history::Entity::FinancialLabel, organization,
        result.id, result.revision, identity,
        userver::formats::json::ValueBuilder(result).ExtractValue());
    transaction.Commit();
    return result;
}

models::FinancialLabel FinancialLabelsComponent::FindFinancialLabel(
    const boost::uuids::uuid& organization, const models::GetFinancialLabelRequest& request) const {
    const auto rows = cluster_->Execute(
        pg::ClusterHostType::kMaster, sql::kGetFinancialLabel, organization, request.id);
    if (rows.IsEmpty())
        throw ApiError<404>{"not_found", "Финансовая метка не найдена"};
    return converters::Convert(rows.AsSingleRow<models::pg::FinancialLabelRaw>());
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
