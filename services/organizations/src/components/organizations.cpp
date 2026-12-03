#include <audit/actions.hpp>
#include <components/organizations.hpp>
#include <converters/organizations.hpp>
#include <models/pg/organization_raw.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/audit/audit.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry_read.hpp>
#include <registry/admin.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/utils/text.hpp>

namespace organizations {
namespace pg = userver::storages::postgres;
using converters::Convert;
using converters::ConvertRows;
using namespace registry_query;

OrganizationsComponent::OrganizationsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-organizations")
                   .GetCluster()) {}

models::OrganizationsListResult OrganizationsComponent::ListOrganizations(
    const models::ListOrganizationsRequest& request) const {
    const auto page = registry::ReadPage<registry::Row<models::pg::OrganizationRaw>>(cluster_,
        kOrganizations, request, kOrganizationsScope, [](const auto& row) { return row.Value.Id; });
    return models::OrganizationsListResult{
        .items = registry::ConvertItems(page.Rows, [](const auto& row) { return Convert(row); }),
        .next_cursor = page.NextCursor};
}

models::OrganizationResult OrganizationsComponent::CreateOrganization(
    const models::CreateOrganizationRequest& request,
    const platform::auth::Identity& identity) const {
    try {
        const auto name = userver::utils::text::Trim(request.name);
        if (name.empty())
            throw platform::ApiError<400>{"empty_name", "Укажите название организации"};

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        const auto organization =
            Convert(transaction.Execute(sql::kCreateOrganization, request.id, name)
                        .AsSingleRow<models::pg::OrganizationRaw>());
        transaction.Execute(sql::kCreateDefaultRoles, organization.id);
        platform::audit::Record(transaction, organization.id, identity, audit::kCreateOrganization,
            organization.id, organization.revision, request, organization);

        transaction.Commit();
        return models::OrganizationResult{.organization = organization};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw platform::ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}

models::OrganizationResult OrganizationsComponent::UpdateOrganization(
    const models::UpdateOrganizationRequest& request,
    const platform::auth::Identity& identity) const {
    try {
        const auto name = userver::utils::text::Trim(request.name);
        if (name.empty())
            throw platform::ApiError<400>{"empty_name", "Укажите название организации"};

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        const auto rows = transaction.Execute(sql::kLockOrganization, request.id);
        if (rows.IsEmpty())
            throw platform::ApiError<404>{"organization_not_found", "Организация не найдена"};
        if (rows.AsSingleRow<models::pg::OrganizationRaw>().Revision != request.expected_revision)
            throw platform::ApiError<409>{"revision_conflict", "Организация уже изменена"};
        const auto organization =
            Convert(transaction.Execute(sql::kUpdateOrganization, request.id, name, request.enabled)
                        .AsSingleRow<models::pg::OrganizationRaw>());
        platform::audit::Record(transaction, organization.id, identity, audit::kUpdateOrganization,
            organization.id, organization.revision, request, organization);

        transaction.Commit();
        return models::OrganizationResult{.organization = organization};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw platform::ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}
}  // namespace organizations
