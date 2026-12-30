#include <clients/logistics/client.hpp>
#include <components/service_charges.hpp>
#include <converters/invoice.hpp>
#include <converters/service_charge.hpp>
#include <converters/service_charge_input.hpp>
#include <domain/audit.hpp>
#include <domain/money.hpp>
#include <map>
#include <models/pg/financial_label_raw.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/reporting_charge_row.hpp>
#include <models/service_charge_total_row.hpp>
#include <platform/auth/identity.hpp>
#include <platform/charge_amounts.hpp>
#include <platform/date_validation.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <platform/registry_read.hpp>
#include <registry/service_charge_query.hpp>
#include <set>
#include <storage/financial_labels.hpp>
#include <storage/invoices.hpp>
#include <storage/service_charges.hpp>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text_light.hpp>
#include <vector>

namespace finance {
namespace pg = userver::storages::postgres;

ServiceChargesComponent::ServiceChargesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()),
      exchange_rates_(context.FindComponent<ExchangeRates>()),
      logistics_(context.FindComponent<clients::logistics::Component>().GetClient()) {}

void ServiceChargesComponent::CheckScope(
    std::string_view token, const models::ServiceChargeScope& scope) const {
    if (scope.transportation_id.has_value() && !scope.shipment_id.has_value())
        throw platform::ApiError<400>{"shipment_required", "Для услуги перевозки нужна поставка"};
    try {
        if (scope.transportation_id.has_value()) {
            const auto transportation =
                logistics_
                    .ApiV1TransportationsGet(
                        {.body = {.transportation_id = scope.transportation_id.value()}}, token)
                    .transportation;
            if (transportation.shipment_id != scope.shipment_id.value())
                throw platform::ApiError<400>{
                    "wrong_shipment", "Перевозка относится к другой поставке"};
        } else if (scope.shipment_id.has_value()) {
            logistics_.ApiV1ShipmentsGet(
                {.body = {.shipment_id = scope.shipment_id.value()}}, token);
        }
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{
            "forbidden_reference", "Нет доступа к связанным данным услуги"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{
            "reference_not_found", "Связанный объект не найден в организации"};
    }
}

models::ServiceCharge ServiceChargesComponent::SaveServiceCharge(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::SaveServiceChargeRequest& request, const models::ConversionRate& exchange_rate,
    bool can_write_invoices) const {
    const auto& body = request;
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Тот же порядок блокировок, что при включении услуги: услуга, затем счёт.
    if (request.expected_revision != 0)
        storage::service_charges::Lock(transaction, organization, std::vector{request.id});
    const auto label = storage::financial_labels::Find(transaction, organization, request.label_id);
    if (!label.has_value())
        throw platform::ApiError<404>{"label_not_found", "Финансовая метка не найдена"};
    const auto value =
        converters::ToServiceCharge(request, converters::Convert(*label), exchange_rate);
    const auto saved = request.expected_revision == 0
        ? storage::service_charges::Create(transaction, organization, value)
        : storage::service_charges::Update(
              transaction, organization, value, request.expected_revision);
    if (!saved.has_value())
        throw platform::ApiError<409>{"revision_conflict", "Услуга изменена. Обновите список"};
    auto result = converters::Convert(*saved);
    result.label_name = label->Name;
    platform::audit::Record(transaction, organization, identity,
        request.expected_revision == 0 ? audit::kCreateServiceCharge : audit::kUpdateServiceCharge,
        result.id, result.revision, request, result);
    const auto assigned = storage::invoices::AssignedInvoice(transaction, organization, value.Id);
    if (assigned.has_value()) {
        if (!can_write_invoices)
            throw platform::ApiError<403>{"forbidden", "Нет права изменения счетов"};

        auto invoice = storage::invoices::Lock(transaction, organization, *assigned);
        invoice.Replace(value);
        storage::invoices::UpdateCharge(transaction, organization, invoice.Row.Id, value);
        invoice.RequireUnpaid();
        const auto details = storage::invoices::Save(transaction, organization, invoice);
        platform::audit::Record(transaction, organization, identity, audit::kReplaceServiceCharge,
            details.invoice.id, details.invoice.revision, request, details);
    }
    if (body.target_invoice_id.has_value()) {
        if (!can_write_invoices)
            throw platform::ApiError<403>{"forbidden", "Нет права изменения счетов"};

        if (body.expected_revision != 0 || !body.target_invoice_revision.has_value())
            throw platform::ApiError<400>{
                "invalid_invoice_target", "Создавать услугу из счёта можно только с его редакцией"};
        if (assigned.has_value())
            throw platform::ApiError<409>{"service_charge_invoiced", "Услуга уже включена в счёт"};
        auto invoice = storage::invoices::Lock(transaction, organization, *body.target_invoice_id);
        const auto included = invoice.IncludedCharges();
        invoice.Include(value, *body.target_invoice_revision);
        invoice.RequireUnpaid();
        const auto details = storage::invoices::Save(transaction, organization, invoice);
        platform::audit::Record(transaction, organization, identity, audit::kIncludeServiceCharge,
            details.invoice.id, details.invoice.revision, request, details,
            domain::ChangedCharges(included, invoice.IncludedCharges()));
        storage::invoices::AddCharge(transaction, organization, invoice.Row.Id, value);
    } else if (body.target_invoice_revision.has_value())
        throw platform::ApiError<400>{"invalid_invoice_target", "Укажите счёт для новой услуги"};
    transaction.Commit();
    return result;
}

models::ServiceChargeListResult ServiceChargesComponent::ListServiceCharges(
    const boost::uuids::uuid& organization,
    const models::ListServiceChargesRequest& request) const {
    const auto& scope = request.scope;
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    models::ServiceChargeListResult response;
    response.items = storage::service_charges::List(transaction, organization, request);
    if (response.items.size() > static_cast<std::size_t>(request.limit)) {
        response.items.pop_back();
        response.next_after = response.items.back().id;
    }
    response.invoices =
        storage::service_charges::Invoices(transaction, organization, response.items);
    if (!scope.shipment_id.has_value()) {
        transaction.Commit();
        const auto settings = storage::settings::Find(cluster_, organization);
        response.reporting = {
            .currency = settings.reporting_currency, .missing_rates = {}, .summary = {}};
        return response;
    }
    for (const auto& amounts :
        storage::service_charges::Totals(transaction, organization, request)) {
        if (amounts.DirectIncome)
            response.summary.own.push_back({.currency = amounts.Currency,
                .expense_minor = amounts.DirectExpense.value(),
                .income_minor = amounts.DirectIncome.value()});
        if (amounts.TransportationIncome)
            response.summary.transportations.push_back({.currency = amounts.Currency,
                .expense_minor = amounts.TransportationExpense.value(),
                .income_minor = amounts.TransportationIncome.value()});
        response.summary.combined.push_back({.currency = amounts.Currency,
            .expense_minor = amounts.Expense,
            .income_minor = amounts.Income});
    }
    const auto reporting_rows =
        storage::service_charges::ReportingCharges(transaction, organization, request);
    transaction.Commit();
    const auto settings = storage::settings::Find(cluster_, organization);
    response.reporting = BuildReporting(
        settings.reporting_currency, reporting_rows, scope.transportation_id.has_value());
    return response;
}

models::ServiceCharge ServiceChargesComponent::FindServiceCharge(
    const boost::uuids::uuid& organization, const models::GetServiceChargeRequest& request) const {
    const auto charge = storage::service_charges::Find(cluster_, organization, request.id);
    if (!charge.has_value())
        throw platform::ApiError<404>{"service_charge_not_found", "Услуга не найдена"};
    std::vector result{converters::Convert(*charge)};
    storage::financial_labels::NameCharges(cluster_, organization, result);
    return std::move(result.front());
}

bool ServiceChargesComponent::ApplyServiceChargeImport(const platform::auth::Identity& identity,
    const models::ImportServiceChargesRequest& request) const {
    const auto& command = request;
    auto actor = identity;
    if (actor.Issuer != command.actor_issuer)
        throw platform::ApiError<400>{"invalid_actor", "Некорректный провайдер пользователя"};
    const auto producer = actor.ClientId;
    actor.Subject = command.actor_subject;
    const auto document = userver::formats::json::ValueBuilder(command).ExtractValue();
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    if (!storage::service_charges::RegisterImport(
            transaction, command.organization_id, producer, command.id, document)) {
        const auto saved = storage::service_charges::FindImport(
            transaction, command.organization_id, producer, command.id);
        if (saved != document &&
            userver::formats::json::ValueBuilder(
                models::ParseModelJson(
                    saved, std::type_identity<models::ImportServiceChargesRequest>{}))
                    .ExtractValue() != document)
            throw platform::ApiError<409>{
                "import_conflict", "Ключ переноса уже использован для другого расчёта"};
        transaction.Commit();
        return true;
    }
    std::vector<boost::uuids::uuid> label_ids;
    for (const auto& charge : command.items)
        label_ids.push_back(charge.label_id);
    const auto labels =
        storage::financial_labels::Find(transaction, command.organization_id, label_ids);
    std::set<boost::uuids::uuid> ids;
    for (const auto& charge : command.items) {
        if (!ids.insert(charge.id).second || charge.expected_revision != 0 || !charge.shipment_id ||
            charge.transportation_id || charge.target_invoice_id || charge.archived ||
            charge.currency != charge.invoice_currency || charge.contract_id ||
            (charge.manual_invoice_rate_millionths &&
                *charge.manual_invoice_rate_millionths != 1000000))
            throw platform::ApiError<400>{
                "invalid_import", "Некорректные услуги для переноса в поставку"};
        const auto stored_label = labels.find(charge.label_id);
        if (stored_label == labels.end())
            throw platform::ApiError<404>{"label_not_found", "Метка не найдена в организации"};
        auto label = converters::Convert(stored_label->second);
        // Суммы и НДС берём из согласованного снимка, а не из текущего справочника.
        label.archived = false;
        label.direction = models::FinancialLabelDirection::Both;
        const auto value = converters::ToServiceCharge(charge, label,
            {.Millionths = 1000000, .Date = charge.service_date, .Source = "identity"});
        const auto saved =
            storage::service_charges::Create(transaction, command.organization_id, value);
        if (!saved.has_value())
            throw platform::ApiError<409>{"charge_conflict", "Услуга уже существует вне переноса"};
        auto result = converters::Convert(*saved);
        result.label_name = label.name;
        platform::audit::Record(transaction, command.organization_id, actor,
            audit::kImportServiceCharge, result.id, result.revision, charge, result);
    }
    transaction.Commit();
    return true;
}

models::ServiceChargeRegistryResult ServiceChargesComponent::ListServiceChargeRegistry(
    const boost::uuids::uuid& organization,
    const models::ServiceChargeRegistryRequest& request) const {
    const auto page = platform::registry::ReadPage<models::ServiceChargeRegistryRow>(cluster_,
        registry_query::service_charges::kRegistry, request, organization,
        [](const auto& row) { return row.Charge.Id; });
    models::ServiceChargeRegistryResult response;
    for (const auto& row : page.Rows)
        response.items.push_back(converters::Convert(row.Charge));
    storage::financial_labels::NameCharges(cluster_, organization, response.items);
    // Привязки к счетам дочитываются отдельным запросом по id строк страницы.
    response.invoices = storage::service_charges::Invoices(cluster_, organization, response.items);
    response.next_cursor = page.NextCursor;
    return response;
}

models::RegistryFilterValues ServiceChargesComponent::GetServiceChargeFilterValues(
    const boost::uuids::uuid& organization,
    const models::ServiceChargeFilterValuesRequest& request) const {
    return platform::registry::ReadFilterValues<models::RegistryFilterValues>(
        cluster_, registry_query::service_charges::kRegistry, request, organization);
}

models::ReportingSummary ServiceChargesComponent::BuildReporting(const std::string& currency,
    const std::vector<models::ReportingChargeRow>& rows, bool transportation_scope) const {
    struct Totals {
        domain::WideAmount Income = 0;
        domain::WideAmount Expense = 0;
        bool Present = false;
    } direct, transportations, combined;

    models::ReportingSummary result{.currency = currency, .missing_rates = {}, .summary = {}};
    using Date = userver::utils::datetime::Date;
    std::map<std::pair<Date, std::string>, std::optional<models::ConversionRate>> rates;
    std::set<std::pair<Date, std::string>> missing;
    for (const auto& charge : rows) {
        domain::WideAmount amount;
        if (currency == charge.InvoiceCurrency)
            amount = charge.InvoiceTotalMinor;
        else {
            const auto key = std::pair{charge.Date, charge.Currency};
            if (!rates.contains(key)) {
                try {
                    rates.emplace(key,
                        exchange_rates_.GetConversionRate(charge.Currency, currency, charge.Date));
                } catch (const platform::ApiError<503>&) {
                    rates.emplace(key, std::nullopt);
                }
            }
            if (!rates.at(key).has_value()) {
                missing.insert(key);
                continue;
            }
            amount = domain::ConvertAmount(
                domain::WideAmount{charge.TotalMinor}, rates.at(key).value().Millionths);
        }
        auto& group =
            charge.TransportationId.has_value() && !transportation_scope ? transportations : direct;
        group.Present = combined.Present = true;
        if (models::ParseEnumScalar(charge.Direction, models::ServiceChargeDirection{}) ==
            models::ServiceChargeDirection::Income) {
            group.Income += amount;
            combined.Income += amount;
        } else {
            group.Expense += amount;
            combined.Expense += amount;
        }
    }
    for (const auto& [date, from] : missing)
        result.missing_rates.push_back({.currency = from, .date = date});
    const auto append = [&](auto& target, const Totals& totals) {
        if (totals.Present)
            target.push_back({.currency = currency,
                .expense_minor = totals.Expense.str(),
                .income_minor = totals.Income.str()});
    };
    append(result.summary.own, direct);
    append(result.summary.transportations, transportations);
    append(result.summary.combined, combined);
    return result;
}
}  // namespace finance
