#include <audit/actions.hpp>
#include <components/members.hpp>
#include <converters/organizations.hpp>
#include <domain/access.hpp>
#include <models/errors.hpp>
#include <models/pg/member_raw.hpp>
#include <models/provisioning_row.hpp>
#include <platform/audit/audit.hpp>
#include <platform/contact_validation.hpp>
#include <platform/db.hpp>
#include <platform/registry_read.hpp>
#include <platform/text.hpp>
#include <registry/admin.hpp>
#include <storage/access.hpp>
#include <storage/journal_keys.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/exceptions.hpp>
#include <userver/utils/text.hpp>

namespace organizations {
namespace pg = userver::storages::postgres;
using converters::Convert;
using converters::ConvertRows;
using namespace registry_query;

MembersComponent::MembersComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context), keycloak_users_(context.FindComponent<KeycloakUsers>()),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-organizations")
                   .GetCluster()) {}

models::MembersListResult MembersComponent::ListMembers(
    const models::ListMembersRequest& request, const platform::auth::Identity& identity) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    domain::RequireAdministrator(identity,
        storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
    const auto scope = registry::CursorScope(request, request.organization_id);
    if (!registry::CursorMatches(request, scope, EnumValue(request.sort) == "subject"))
        throw ApiError<400>{"invalid_cursor", "Курсор не соответствует фильтрам или сортировке"};

    const auto query = MemberQuery(request);
    auto rows = platform::registry::ExecuteWithCustomPlan(transaction, query)
                    .AsContainer<std::vector<registry::Row<models::pg::MemberRaw>>>(pg::kRowTag);

    const bool more = rows.size() > static_cast<std::size_t>(request.limit);
    if (more)
        rows.pop_back();

    std::optional<models::MemberListCursor> next;
    if (more)
        next = models::MemberListCursor{
            .id = rows.back().Value.Subject, .scope = scope, .value = rows.back().SortKey};
    const auto items = registry::ConvertItems(rows, [](const auto& row) { return Convert(row); });

    transaction.Commit();
    return models::MembersListResult{.items = items, .next_cursor = next};
}

models::MemberResult MembersComponent::CreateMember(
    const models::CreateMemberRequest& request, const platform::auth::Identity& identity) const {
    try {
        const auto email = userver::utils::text::Trim(request.email);
        const auto last_name = userver::utils::text::Trim(request.last_name);
        const auto first_name = userver::utils::text::Trim(request.first_name);
        const auto middle_name =
            platform::TrimToOptional(request.middle_name.value_or(std::nullopt));
        if (last_name.empty() || first_name.empty() || !platform::IsEmail(email))
            throw ApiError<400>{"invalid_profile", "Укажите фамилию, имя и корректный email"};
        const auto role = request.role;
        userver::formats::json::ValueBuilder intent;
        intent["username"] = request.username;
        intent["email"] = email;
        intent["last_name"] = last_name;
        intent["first_name"] = first_name;
        intent["middle_name"] = middle_name;
        intent["role"] = role;
        const auto payload = intent.ExtractValue();
        {
            auto transaction =
                cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
            domain::RequireAdministrator(identity,
                storage::GetAdministratorPermissions(
                    transaction, request.organization_id, identity));
            storage::GetRole(transaction, request.organization_id, request.role);
            transaction.Execute(sql::kSaveProvisioning, request.request_id, request.organization_id,
                identity.ActorId(), payload);
            const auto [organization, actor, saved, subject] =
                transaction.Execute(sql::kGetProvisioning, request.request_id)
                    .AsSingleRow<models::ProvisioningRow>(pg::kRowTag);
            if (organization != request.organization_id || actor != identity.ActorId() ||
                saved != payload)
                throw ApiError<409>{
                    "request_conflict", "Идентификатор запроса уже использован для других данных"};
            if (subject.has_value()) {
                const auto member = Convert(transaction
                                                .Execute(sql::kGetMembership, organization,
                                                    identity.Issuer, subject.value())
                                                .AsSingleRow<models::pg::MemberRaw>());
                transaction.Commit();
                return models::MemberResult{.member = member};
            }
            transaction.Commit();
        }
        const auto user = keycloak_users_.Create(request.request_id, request.username, email,
            last_name, first_name, middle_name, request.temporary_password);

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        domain::RequireAdministrator(identity,
            storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
        const auto [organization, actor, saved, subject] =
            transaction.Execute(sql::kGetProvisioning, request.request_id)
                .AsSingleRow<models::ProvisioningRow>(pg::kRowTag);
        if (subject.has_value()) {
            const auto member = Convert(
                transaction
                    .Execute(sql::kGetMembership, organization, identity.Issuer, subject.value())
                    .AsSingleRow<models::pg::MemberRaw>());
            transaction.Commit();
            return models::MemberResult{.member = member};
        }
        transaction.Execute(sql::kAddMember, organization, identity.Issuer, Convert(user, role));
        const auto member = Convert(
            transaction.Execute(sql::kGetMembership, organization, identity.Issuer, user.Subject)
                .AsSingleRow<models::pg::MemberRaw>());
        transaction.Execute(sql::kCompleteProvisioning, request.request_id, user.Subject);
        // Временный пароль в журнал не попадает.
        userver::formats::json::ValueBuilder logged(request);
        logged.Remove("temporary_password");
        platform::audit::Record(transaction, organization, identity, audit::kCreateMember,
            storage::GetProfileId(transaction, identity.Issuer, user.Subject), member.revision,
            logged.ExtractValue(), member);

        transaction.Commit();
        return models::MemberResult{.member = member};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}

models::MemberResult MembersComponent::AddExistingMember(
    const models::AddMemberRequest& request, const platform::auth::Identity& identity) const {
    try {
        {
            auto transaction =
                cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
            domain::RequireAdministrator(identity,
                storage::GetAdministratorPermissions(
                    transaction, request.organization_id, identity));
            storage::GetRole(transaction, request.organization_id, request.role);
            transaction.Commit();
        }
        // Сетевое обращение выполняется без открытой транзакции и блокировок БД.
        const auto user = keycloak_users_.Find(request.username);

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        domain::RequireAdministrator(identity,
            storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
        transaction.Execute(
            sql::kAddMember, request.organization_id, identity.Issuer, Convert(user, request.role));
        const auto member = Convert(transaction
                                        .Execute(sql::kGetMembership, request.organization_id,
                                            identity.Issuer, user.Subject)
                                        .AsSingleRow<models::pg::MemberRaw>());
        platform::audit::Record(transaction, request.organization_id, identity, audit::kAddMember,
            storage::GetProfileId(transaction, identity.Issuer, user.Subject), member.revision,
            request, member);

        transaction.Commit();
        return models::MemberResult{.member = member};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}

models::MemberResult MembersComponent::UpdateMemberAccess(
    const models::UpdateMemberRequest& request, const platform::auth::Identity& identity) const {
    try {

        auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
        storage::LockOrganization(transaction, request.organization_id);
        domain::RequireAdministrator(identity,
            storage::GetAdministratorPermissions(transaction, request.organization_id, identity));
        const auto rows = transaction.Execute(
            sql::kGetMembership, request.organization_id, identity.Issuer, request.subject);
        if (rows.IsEmpty())
            throw ApiError<404>{"member_not_found", "Сотрудник не найден"};
        const auto previous = rows.AsSingleRow<models::pg::MemberRaw>();
        if (previous.Revision != request.expected_revision)
            throw ApiError<409>{"revision_conflict", "Доступ сотрудника уже изменён"};
        const auto role = request.role;
        const auto previous_role =
            storage::GetRole(transaction, request.organization_id, previous.Role);
        const auto next_role = storage::GetRole(transaction, request.organization_id, role);
        if (previous.Enabled && domain::ManagesOrganization(previous_role.Permissions) &&
            (!request.enabled || !domain::ManagesOrganization(next_role.Permissions)) &&
            transaction.Execute(sql::kCountAdministrators, request.organization_id)
                    .AsSingleRow<std::int64_t>() <= 1)
            throw ApiError<409>{
                "last_administrator", "Нельзя отключить или понизить последнего администратора"};
        const auto member = Convert(transaction
                                        .Execute(sql::kUpdateMember, request.organization_id,
                                            identity.Issuer, request.subject, role, request.enabled)
                                        .AsSingleRow<models::pg::MemberRaw>());
        platform::audit::Record(transaction, request.organization_id, identity,
            audit::kUpdateMember,
            storage::GetProfileId(transaction, identity.Issuer, request.subject), member.revision,
            request, member);

        transaction.Commit();
        return models::MemberResult{.member = member};
    } catch (const userver::storages::postgres::UniqueViolation&) {
        throw ApiError<409>{"already_exists", "Такая запись уже существует"};
    }
}

models::MemberResult MembersComponent::UpdateMemberProfile(
    const models::UpdateMemberProfileRequest& request,
    const platform::auth::Identity& identity) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    domain::RequireAdministrator(identity,
        storage::GetAdministratorPermissions(transaction, request.organization_id, identity));

    const auto last = userver::utils::text::Trim(request.last_name);
    const auto first = userver::utils::text::Trim(request.first_name);
    const auto middle = platform::TrimToOptional(request.middle_name.value_or(std::nullopt));
    if (last.empty() || first.empty())
        throw ApiError<400>{"invalid_profile", "Укажите фамилию и имя"};

    const auto changed = transaction.Execute(sql::kUpdateMemberProfile, request.organization_id,
        identity.Issuer, request.subject, last, first, middle);
    if (changed.IsEmpty())
        throw ApiError<404>{"member_not_found", "Сотрудник не найден"};

    const auto member = Convert(
        transaction
            .Execute(sql::kGetMembership, request.organization_id, identity.Issuer, request.subject)
            .AsSingleRow<models::pg::MemberRaw>());
    platform::audit::Record(transaction, request.organization_id, identity,
        audit::kUpdateMemberProfile,
        storage::GetProfileId(transaction, identity.Issuer, request.subject), member.revision,
        request, member);

    transaction.Commit();
    return models::MemberResult{.member = member};
}

std::optional<std::string> MembersComponent::FindProfileDisplayName(
    const platform::auth::Identity& identity) const {
    const auto rows = cluster_->Execute(pg::ClusterHostType::kMaster, sql::kGetProfileDisplayName,
        identity.Issuer, identity.Subject);
    if (rows.IsEmpty())
        return std::nullopt;

    return rows.AsSingleRow<std::string>();
}
}  // namespace organizations
