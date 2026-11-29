#include <components/service_charges.hpp>
#include <converters/invoice.hpp>
#include <converters/service_charge.hpp>
#include <converters/service_charge_input.hpp>
#include <domain/money.hpp>
#include <finance/sql_queries.hpp>
#include <map>
#include <models/errors.hpp>
#include <models/pg/financial_label_raw.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/reporting_charge_row.hpp>
#include <models/service_charge_total_row.hpp>
#include <platform/auth/identity.hpp>
#include <platform/charge_amounts.hpp>
#include <platform/date_validation.hpp>
#include <platform/db.hpp>
#include <platform/registry_read.hpp>
#include <registry/service_charge_query.hpp>
#include <set>
#include <storage/history.hpp>
#include <storage/invoices.hpp>
#include <storage/service_charges.hpp>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text_light.hpp>

namespace finance {
namespace pg = userver::storages::postgres;

ServiceChargesComponent::ServiceChargesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()),
      exchange_rates_(context.FindComponent<ExchangeRates>()) {}

models::ServiceCharge ServiceChargesComponent::SaveServiceCharge(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::SaveServiceChargeRequest& request, const models::ServiceChargeParties& parties,
    const models::ConversionRate& exchange_rate, bool can_write_invoices) const {
    const auto& body = request;
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    // Тот же порядок блокировок, что при включении услуги: услуга, затем счёт.
    if (request.expected_revision != 0)
        storage::service_charges::Lock(transaction, organization, std::vector{request.id});
    const auto label =
        storage::service_charges::FindLabel(transaction, organization, request.label_id);
    if (!label.has_value())
        throw ApiError<404>{"label_not_found", "Финансовая метка не найдена"};
    const auto value =
        converters::ToServiceCharge(request, converters::Convert(*label), parties, exchange_rate);
    const auto saved = request.expected_revision == 0
        ? storage::service_charges::Create(transaction, organization, value)
        : storage::service_charges::Update(
              transaction, organization, value, request.expected_revision);
    if (!saved.has_value())
        throw ApiError<409>{"revision_conflict", "Услуга изменена. Обновите список"};
    const auto result = converters::Convert(*saved);
    storage::history::Write(transaction, organization, identity, result);
    const auto assigned = storage::invoices::AssignedInvoice(transaction, organization, value.Id);
    if (assigned.has_value()) {
        if (!can_write_invoices)
            throw ApiError<403>{"forbidden", "Нет права изменения счетов"};

        auto invoice = storage::invoices::Lock(transaction, organization, *assigned);
        invoice.Replace(value);
        storage::invoices::UpdateCharge(transaction, organization, invoice.Row.Id, value);
        invoice.RequireUnpaid();
        storage::invoices::Save(transaction, organization, invoice, identity);
    }
    if (body.target_invoice_id.has_value()) {
        if (!can_write_invoices)
            throw ApiError<403>{"forbidden", "Нет права изменения счетов"};

        if (body.expected_revision != 0 || !body.target_invoice_revision.has_value())
            throw ApiError<400>{
                "invalid_invoice_target", "Создавать услугу из счёта можно только с его редакцией"};
        if (assigned.has_value())
            throw ApiError<409>{"service_charge_invoiced", "Услуга уже включена в счёт"};
        auto invoice = storage::invoices::Lock(transaction, organization, *body.target_invoice_id);
        invoice.Include(value, *body.target_invoice_revision);
        invoice.RequireUnpaid();
        storage::invoices::Save(transaction, organization, invoice, identity);
        storage::invoices::AddCharge(transaction, organization, invoice.Row.Id, value);
    } else if (body.target_invoice_revision.has_value())
        throw ApiError<400>{"invalid_invoice_target", "Укажите счёт для новой услуги"};
    transaction.Commit();
    return result;
}

models::ServiceChargeListResult ServiceChargesComponent::ListServiceCharges(
    const boost::uuids::uuid& organization,
    const models::ListServiceChargesRequest& request) const {
    const auto& scope = request.scope;
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto rows = transaction.Execute(sql::kListServiceCharges, organization, scope.shipment_id,
        scope.transportation_id, request.after, request.include_archived, request.limit + 1);
    models::ServiceChargeListResult response;
    response.items = converters::ConvertServiceCharges(rows);
    if (response.items.size() > static_cast<std::size_t>(request.limit)) {
        response.items.pop_back();
        response.next_after = response.items.back().id;
    }
    response.invoices = converters::ConvertServiceChargeInvoices(
        transaction.Execute(sql::kListServiceChargeInvoices, organization,
            converters::ServiceChargeIds(response.items)));
    if (!scope.shipment_id.has_value()) {
        transaction.Commit();
        const auto settings = storage::settings::Find(cluster_, organization);
        response.reporting = {
            .currency = settings.reporting_currency, .missing_rates = {}, .summary = {}};
        return response;
    }
    const auto totals = transaction.Execute(
        sql::kServiceChargeTotals, organization, scope.shipment_id, scope.transportation_id);
    for (const auto& row : totals) {
        const auto amounts = row.As<models::ServiceChargeTotalRow>(pg::kRowTag);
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
    const auto reporting_rows = transaction.Execute(
        sql::kReportingServiceCharges, organization, scope.shipment_id, scope.transportation_id);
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
        throw ApiError<404>{"service_charge_not_found", "Услуга не найдена"};
    return converters::Convert(*charge);
}

bool ServiceChargesComponent::ApplyServiceChargeImport(const platform::auth::Identity& identity,
    const models::ImportServiceChargesRequest& request) const {
    const auto& command = request;
    auto actor = identity;
    if (actor.Issuer != command.actor_issuer)
        throw ApiError<400>{"invalid_actor", "Некорректный провайдер пользователя"};
    const auto producer = actor.ClientId;
    actor.Subject = command.actor_subject;
    const auto document = userver::formats::json::ValueBuilder(command).ExtractValue();
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inserted = transaction.Execute(
        sql::kRegisterServiceChargeImport, command.organization_id, producer, command.id, document);
    if (inserted.IsEmpty()) {
        const auto old = transaction.Execute(
            sql::kGetServiceChargeImport, command.organization_id, producer, command.id);
        const auto saved = old.AsSingleRow<userver::formats::json::Value>();
        if (saved != document &&
            userver::formats::json::ValueBuilder(
                models::ParseModelJson(
                    saved, std::type_identity<models::ImportServiceChargesRequest>{}))
                    .ExtractValue() != document)
            throw ApiError<409>{
                "import_conflict", "Ключ переноса уже использован для другого расчёта"};
        transaction.Commit();
        return true;
    }
    std::set<boost::uuids::uuid> ids;
    for (const auto& item : command.items) {
        const auto& charge = item.charge;
        if (!ids.insert(charge.id).second || charge.expected_revision != 0 || !charge.shipment_id ||
            charge.transportation_id || charge.target_invoice_id || charge.archived ||
            charge.currency != charge.invoice_currency || charge.contract_id ||
            (charge.manual_invoice_rate_millionths &&
                *charge.manual_invoice_rate_millionths != 1000000))
            throw ApiError<400>{"invalid_import", "Некорректные услуги для переноса в поставку"};
        const auto stored_label = storage::service_charges::FindLabel(
            transaction, command.organization_id, charge.label_id);
        if (!stored_label.has_value())
            throw ApiError<404>{"label_not_found", "Метка не найдена в организации"};
        auto label = converters::Convert(*stored_label);
        // Названия, суммы и НДС берём из согласованного снимка, а не текущего справочника.
        label.name = item.label_name;
        label.archived = false;
        label.direction = models::FinancialLabelDirection::Both;
        const auto value = converters::ToServiceCharge(charge, label,
            {.CounterpartyName = item.counterparty_name, .ContractNumber = std::nullopt},
            {.Millionths = 1000000, .Date = charge.service_date, .Source = "identity"});
        const auto saved =
            storage::service_charges::Create(transaction, command.organization_id, value);
        if (!saved.has_value())
            throw ApiError<409>{"charge_conflict", "Услуга уже существует вне переноса"};
        const auto result = converters::Convert(*saved);
        storage::history::Write(transaction, command.organization_id, actor, result);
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
    // Привязки к счетам дочитываются отдельным запросом по id строк страницы.
    response.invoices = converters::ConvertServiceChargeInvoices(
        cluster_->Execute(pg::ClusterHostType::kMaster, sql::kListServiceChargeInvoices,
            organization, converters::ServiceChargeIds(response.items)));
    response.next_cursor = page.NextCursor;
    return response;
}

models::ServiceChargeFilterValuesResult ServiceChargesComponent::GetServiceChargeFilterValues(
    const boost::uuids::uuid& organization,
    models::ServiceChargeFilterValuesRequest request) const {
    try {
        models::ServiceChargeFilterValuesResult result;
        result.fields = platform::registry::DescribeFields<models::RegistryField>(
            registry_query::service_charges::fields::kFields);
        if (!request.field.has_value())
            return result;
        if (request.query.has_value())
            request.query = userver::utils::text::ToLower(request.query.value());
        const auto query = platform::registry::BuildFilterValues(
            registry_query::service_charges::kRegistry, request, organization);
        const auto rows =
            cluster_->Execute(pg::ClusterHostType::kMaster, query.Statement, query.Parameters)
                .AsContainer<std::vector<platform::registry::ValueRow>>(pg::kRowTag);
        platform::registry::FillFilterValues(result, rows, request.limit);
        return result;
    } catch (const platform::registry::FilterError& error) {
        throw ApiError<400>{"invalid_filter", error.what()};
    }
}

models::ReportingSummary ServiceChargesComponent::BuildReporting(
    const std::string& currency, const pg::ResultSet& rows, bool transportation_scope) const {
    struct Totals {
        domain::WideAmount Income = 0;
        domain::WideAmount Expense = 0;
        bool Present = false;
    } direct, transportations, combined;

    models::ReportingSummary result{.currency = currency, .missing_rates = {}, .summary = {}};
    using Date = userver::utils::datetime::Date;
    std::map<std::pair<Date, std::string>, std::optional<models::ConversionRate>> rates;
    std::set<std::pair<Date, std::string>> missing;
    for (const auto& row : rows) {
        const auto charge = row.As<models::ReportingChargeRow>(pg::kRowTag);
        domain::WideAmount amount;
        if (currency == charge.InvoiceCurrency)
            amount = charge.InvoiceTotalMinor;
        else {
            const auto key = std::pair{charge.Date, charge.Currency};
            if (!rates.contains(key)) {
                try {
                    rates.emplace(key,
                        exchange_rates_.GetConversionRate(charge.Currency, currency, charge.Date));
                } catch (const ApiError<503>&) {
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
