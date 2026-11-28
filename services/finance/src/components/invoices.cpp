#include <algorithm>
#include <components/invoices.hpp>
#include <converters/invoice.hpp>
#include <domain/invoice.hpp>
#include <finance/sql_queries.hpp>
#include <helpers/finance_settings.hpp>
#include <helpers/service_charges.hpp>
#include <models/errors.hpp>
#include <models/pg/invoice_raw.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <platform/auth/identity.hpp>
#include <platform/db.hpp>
#include <platform/document_number.hpp>
#include <platform/registry_read.hpp>
#include <registry/invoice_query.hpp>
#include <set>
#include <storage/invoices.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace {
namespace helpers = finance::helpers;
namespace converters = finance::converters;
namespace models = finance::models;
namespace pg = userver::storages::postgres;
namespace sql = finance::sql;
using finance::ApiError;

std::vector<boost::uuids::uuid> InvoiceServiceChargeIds(const models::SaveInvoiceRequest& body) {
    std::set<boost::uuids::uuid> unique;
    for (const auto& id : body.service_charge_ids)
        unique.insert(id);
    if (unique.size() != body.service_charge_ids.size())
        throw ApiError<400>{"duplicate_service_charge", "Услуги не должны повторяться"};
    return {unique.begin(), unique.end()};
}

std::string GenerateInvoiceNumber(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::InvoiceRaw& invoice) {
    const auto settings =
        helpers::ReadFinanceSettings(transaction.Execute(sql::kGetFinanceSettings, organization));
    const auto direction = models::ParseEnumScalar(invoice.Direction, models::InvoiceDirection{});
    const auto& mask = direction == models::InvoiceDirection::Outgoing
        ? settings.outgoing_number_template
        : settings.incoming_number_template;
    const auto period =
        platform::DocumentNumberPeriod(invoice.InvoiceDate, settings.reset_numbers_yearly);
    const auto sequence =
        transaction.Execute(sql::kNextDocumentNumber, organization, invoice.Direction, period)
            .AsSingleRow<std::int64_t>();
    const auto number = platform::FormatDocumentNumber(mask, invoice.InvoiceDate, sequence);
    if (number.size() > 100)
        throw ApiError<400>{"number_too_long", "Номер счёта длиннее 100 символов"};
    return number;
}

// Привязка услуги к счёту та же, что видел пользователь: expected или никакой.
void RequireAssignment(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& service_charge_id,
    const std::optional<boost::uuids::uuid>& expected) {
    const auto assigned =
        finance::storage::invoices::AssignedInvoice(transaction, organization, service_charge_id);
    if (expected.has_value()) {
        if (assigned != expected)
            throw ApiError<409>{
                "assignment_changed", "Привязка услуги изменилась. Обновите список"};
    } else if (assigned.has_value())
        throw ApiError<409>{"service_charge_invoiced", "Услуга уже включена в счёт"};
}

models::InvoiceDetails RemoveCharge(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, finance::domain::Invoice& invoice,
    const boost::uuids::uuid& service_charge_id, const platform::auth::Identity& identity) {
    invoice.Remove(service_charge_id);
    finance::storage::invoices::RemoveCharge(
        transaction, organization, invoice.Row.Id, service_charge_id);
    invoice.RequireUnpaid();
    return finance::storage::invoices::Save(transaction, organization, invoice, identity);
}

finance::domain::Invoice& FindLocked(
    std::vector<finance::domain::Invoice>& invoices, const boost::uuids::uuid& id) {
    const auto found = std::find_if(invoices.begin(), invoices.end(),
        [&](const auto& invoice) { return invoice.Row.Id == id; });
    if (found == invoices.end())
        throw ApiError<404>{"invoice_not_found", "Счёт не найден"};
    return *found;
}
}  // namespace

namespace finance {
namespace pg = userver::storages::postgres;

InvoicesComponent::InvoicesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::InvoicePrintSnapshot InvoicesComponent::ReadInvoicePrintSnapshot(
    const boost::uuids::uuid& organization, const models::InvoicePrintRequest& request) const {
    const auto& body = request;
    auto read = cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto details = storage::invoices::Find(read, organization, body.id);
    if (details.invoice.revision != body.revision)
        throw ApiError<409>{
            "revision_conflict", "Счёт изменён. Обновите карточку перед скачиванием"};
    if (details.invoice.direction != models::InvoiceDirection::Outgoing)
        throw ApiError<400>{"not_outgoing_invoice", "Печатная форма доступна для исходящего счёта"};
    const auto cached =
        read.Execute(sql::kGetInvoicePrintSnapshot, organization, body.id, body.revision);
    read.Commit();
    if (!cached.IsEmpty())
        return {.Details = details,
            .Cached = broker_codegen::ParseJson<models::InvoicePrintData>(
                cached.AsSingleRow<userver::formats::json::Value>())};

    return {.Details = details, .Cached = std::nullopt};
}

models::InvoicePrintData InvoicesComponent::SaveInvoicePrintSnapshot(
    const boost::uuids::uuid& organization, const models::InvoicePrintData& data) const {
    auto write = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto current =
        write.Execute(sql::kLockInvoicePrintRevision, organization, data.invoice.id);
    if (current.IsEmpty() || current.AsSingleRow<std::int64_t>() != data.invoice.revision)
        throw ApiError<409>{
            "revision_conflict", "Счёт изменён. Обновите карточку перед скачиванием"};
    auto saved = write.Execute(sql::kSaveInvoicePrintSnapshot, organization, data.invoice.id,
        data.invoice.revision, userver::formats::json::ValueBuilder(data).ExtractValue());
    if (saved.IsEmpty())
        saved = write.Execute(
            sql::kGetInvoicePrintSnapshot, organization, data.invoice.id, data.invoice.revision);
    const auto result = broker_codegen::ParseJson<models::InvoicePrintData>(
        saved.AsSingleRow<userver::formats::json::Value>());
    write.Commit();
    return result;
}

models::InvoiceDetails InvoicesComponent::SaveInvoice(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveInvoiceRequest& request,
    models::pg::InvoiceRaw value) const {
    const auto ids = InvoiceServiceChargeIds(request);
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    if (value.Number.empty())
        value.Number = GenerateInvoiceNumber(transaction, organization, value);
    // Общий порядок блокировок защищает от одновременного редактирования и включения услуг в
    // счета.
    const auto charges = transaction.Execute(sql::kLockServiceCharges, organization, ids);
    if (charges.Size() != ids.size())
        throw ApiError<404>{"service_charge_not_found", "Услуга не найдена в организации"};
    if (request.previous_invoice_id.has_value()) {
        if (request.expected_revision != 0 || ids.size() != 1)
            throw ApiError<400>{
                "invalid_reassignment", "Новый счёт при перепривязке создаётся из одной услуги"};
        RequireAssignment(transaction, organization, ids.front(), request.previous_invoice_id);
        auto previous =
            storage::invoices::Lock(transaction, organization, *request.previous_invoice_id);
        RemoveCharge(transaction, organization, previous, ids.front(), identity);
    }
    if (!transaction.Execute(sql::kConflictingInvoiceServiceCharges, organization, ids, value.Id)
             .IsEmpty())
        throw ApiError<409>{"service_charge_invoiced", "Услуга уже включена в другой счёт"};
    domain::Invoice invoice;
    invoice.Row = std::move(value);
    invoice.StoredRevision = request.expected_revision;
    invoice.SetCharges(charges.AsContainer<std::vector<models::pg::ServiceChargeRaw>>());

    if (request.expected_revision == 0)
        invoice.PaidMinor = storage::invoices::Paid(transaction, organization, invoice.Row.Id);
    else if (const auto locked =
                 storage::invoices::Lock(transaction, organization, std::vector{invoice.Row.Id});
             !locked.empty())
        invoice.PaidMinor = locked.front().PaidMinor;
    invoice.RequireUnpaid();
    auto result = storage::invoices::Save(transaction, organization, invoice, identity);
    storage::invoices::ReplaceCharges(transaction, organization, invoice);
    transaction.Commit();
    return result;
}

models::InvoiceDetails InvoicesComponent::FindInvoice(
    const boost::uuids::uuid& organization, const models::GetInvoiceRequest& request) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kSlave, platform::db::kReadOnlySnapshot);
    auto result = storage::invoices::Find(transaction, organization, request.id);
    transaction.Commit();
    return result;
}

models::InvoiceListResult InvoicesComponent::ListInvoices(
    const boost::uuids::uuid& organization, const models::ListInvoicesRequest& request) const {
    const auto page = platform::registry::ReadPage<models::InvoiceRegistryRow>(cluster_,
        registry_query::invoices::kRegistry, request, organization,
        [](const auto& row) { return row.Invoice.Id; });
    return models::InvoiceListResult{
        .items = converters::Convert(page.Rows), .next_cursor = page.NextCursor};
}

models::InvoiceCandidatesResult InvoicesComponent::ListServiceChargeCandidates(
    const boost::uuids::uuid& organization,
    const models::ListInvoiceCandidatesRequest& request) const {
    const auto& body = request;
    const auto rows = cluster_->Execute(pg::ClusterHostType::kSlave, sql::kListInvoiceCandidates,
        organization, models::EnumValue(domain::ServiceChargeDirectionFor(body.direction)),
        body.counterparty_id, body.currency, body.contract_id, body.invoice_id, body.after,
        static_cast<std::int32_t>(body.limit + 1));
    auto items = helpers::ConvertServiceCharges(rows);
    std::optional<boost::uuids::uuid> next;
    if (items.size() > static_cast<std::size_t>(body.limit)) {
        items.pop_back();
        next = items.back().id;
    }
    return models::InvoiceCandidatesResult{.items = std::move(items), .next_after = next};
}

models::InvoiceDetails InvoicesComponent::IncludeServiceCharge(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::AddInvoiceServiceChargeRequest& request) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto charges = transaction.Execute(
        sql::kLockServiceCharges, organization, std::vector{request.service_charge_id});
    if (charges.IsEmpty())
        throw ApiError<404>{"service_charge_not_found", "Услуга не найдена"};
    const auto charge = charges.AsSingleRow<models::pg::ServiceChargeRaw>();
    const auto& previous_id = request.previous_invoice_id;
    RequireAssignment(transaction, organization, charge.Id, previous_id);
    std::vector<boost::uuids::uuid> invoice_ids{request.invoice_id};
    if (previous_id.has_value())
        invoice_ids.push_back(*previous_id);
    auto invoices = storage::invoices::Lock(transaction, organization, invoice_ids);
    auto& target = FindLocked(invoices, request.invoice_id);
    target.Include(charge, request.expected_revision);
    if (previous_id.has_value()) {
        if (*previous_id == request.invoice_id)
            throw ApiError<400>{"same_invoice", "Выберите другой счёт"};
        RemoveCharge(
            transaction, organization, FindLocked(invoices, *previous_id), charge.Id, identity);
    }
    target.RequireUnpaid();
    auto result = storage::invoices::Save(transaction, organization, target, identity);
    storage::invoices::AddCharge(transaction, organization, target.Row.Id, charge);
    transaction.Commit();
    return result;
}

models::InvoiceDetails InvoicesComponent::DetachServiceCharge(
    const boost::uuids::uuid& organization, const platform::auth::Identity& identity,
    const models::DetachInvoiceServiceChargeRequest& request) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto charges = transaction.Execute(
        sql::kLockServiceCharges, organization, std::vector{request.service_charge_id});
    if (charges.IsEmpty())
        throw ApiError<404>{"service_charge_not_found", "Услуга не найдена"};
    const auto charge = charges.AsSingleRow<models::pg::ServiceChargeRaw>();
    RequireAssignment(transaction, organization, charge.Id, std::optional{request.invoice_id});
    auto invoice = storage::invoices::Lock(transaction, organization, request.invoice_id);
    auto result = RemoveCharge(transaction, organization, invoice, charge.Id, identity);
    transaction.Commit();
    return result;
}

models::InvoiceFilterValuesResult InvoicesComponent::GetInvoiceFilterValues(
    const boost::uuids::uuid& organization,
    const models::InvoiceFilterValuesRequest& request) const {
    try {
        models::InvoiceFilterValuesResult result;
        result.fields = platform::registry::DescribeFields<models::RegistryField>(
            registry_query::invoices::registry_fields::kFields);
        if (!request.field.has_value())
            return result;
        const auto query = platform::registry::BuildFilterValues(
            registry_query::invoices::kRegistry, request, organization);
        const auto rows =
            cluster_->Execute(pg::ClusterHostType::kMaster, query.Statement, query.Parameters)
                .AsContainer<std::vector<platform::registry::ValueRow>>(pg::kRowTag);
        platform::registry::FillFilterValues(result, rows, request.limit);
        return result;
    } catch (const platform::registry::FilterError& error) {
        throw ApiError<400>{"invalid_filter", error.what()};
    }
}

}  // namespace finance
