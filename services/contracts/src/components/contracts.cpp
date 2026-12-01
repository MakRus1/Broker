#include <algorithm>
#include <audit/actions.hpp>
#include <components/contracts.hpp>
#include <converters/contracts.hpp>
#include <converters/history.hpp>
#include <models/errors.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/document_number.hpp>
#include <platform/http_client.hpp>
#include <storage/contracts.hpp>
#include <storage/numbering.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace {
namespace models = contracts::models;
namespace pg = userver::storages::postgres;
namespace storage = contracts::storage;
using contracts::ApiError;

std::string GenerateContractNumber(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, userver::utils::datetime::Date date) {
    const auto settings = storage::numbering::Find(transaction, organization);
    const auto sequence = storage::numbering::NextSequence(
        transaction, organization, date, settings.reset_number_yearly);
    const auto number = platform::FormatDocumentNumber(settings.number_template, date, sequence);
    if (number.size() > 128)
        throw ApiError<400>{"number_too_long", "Номер договора длиннее 128 символов"};
    return number;
}
}  // namespace

namespace contracts {
namespace pg = userver::storages::postgres;

ContractsComponent::ContractsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-contracts").GetCluster()) {
}

void ContractsComponent::ValidateContractParties(
    std::string_view token, const models::SaveContractRequest& value) const {
    try {
        for (const auto& id : {value.own_company_id, value.counterparty_id}) {
            const auto party =
                counterparties_.ApiV1CounterpartiesGet({.body = {.id = id}}, token).counterparty;
            if (party.archived)
                throw ApiError<409>{"archived_party", "Выберите действующие стороны договора"};
            if (id == value.own_company_id && !party.own_company)
                throw ApiError<400>{"not_own_company", "Выберите собственное юридическое лицо"};
            const auto account = id == value.own_company_id ? value.own_bank_account_id
                                                            : value.counterparty_bank_account_id;
            if (!account.has_value())
                continue;
            const auto accounts = counterparties_.ApiV1CounterpartiesBankAccountsList(
                {.body = {.counterparty_id = id}}, token);
            const auto found = std::find_if(accounts.items.begin(), accounts.items.end(),
                [&](const auto& item) { return item.id == account.value(); });
            if (found == accounts.items.end())
                throw ApiError<400>{"invalid_account", "Счёт не принадлежит выбранной стороне"};
            if (found->archived || found->currency != value.currency)
                throw ApiError<400>{
                    "invalid_account", "Выберите действующий счёт в валюте договора"};
        }
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw ApiError<403>{"forbidden_party", "Нет доступа к сторонам или счетам договора"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw ApiError<404>{"party_not_found", "Сторона договора не найдена в организации"};
    }
}

models::Contract ContractsComponent::FindContract(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {
    return storage::contracts::Find(cluster_, organization, id);
}

std::vector<models::ContractEvent> ContractsComponent::GetHistory(
    const boost::uuids::uuid& organization, const models::ContractHistoryRequest& request) const {
    // Договоры не удаляются, поэтому наличие и история читаются в одном снимке.
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (!storage::contracts::Exists(transaction, organization, request.id))
        throw ApiError<404>{"not_found", "Договор не найден"};
    const auto entries = platform::audit::List(transaction, organization, audit::kContractHistory,
        request.id, request.before, request.limit);
    transaction.Commit();
    return converters::ConvertHistory(entries);
}

models::Contract ContractsComponent::SaveContract(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveContractRequest& request) const {
    auto value = converters::Convert(request);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    if (value.Number.empty())
        value.Number = GenerateContractNumber(transaction, organization, value.ContractDate);

    const auto result =
        storage::contracts::Save(transaction, organization, value, request.expected_revision);
    if (!result.has_value())
        throw ApiError<409>{"revision_conflict", "Договор изменён. Обновите карточку"};
    platform::audit::Record(transaction, organization, identity,
        request.expected_revision == 0 ? audit::kCreateContract : audit::kUpdateContract,
        result->id, result->revision, request, *result);
    transaction.Commit();
    return *result;
}

}  // namespace contracts
