#include <array>
#include <audit/actions.hpp>
#include <components/financial_history.hpp>
#include <map>
#include <models/errors.hpp>
#include <models/invoice_name_row.hpp>
#include <openapi/models.hpp>
#include <platform/db.hpp>
#include <set>
#include <span>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json/value.hpp>
#include <userver/formats/parse/boost_uuid.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/chrono.hpp>
#include <userver/storages/postgres/io/json_types.hpp>

namespace {
namespace models = finance::models;
namespace pg = userver::storages::postgres;
using finance::ApiError;

using Json = userver::formats::json::Value;
using Format = models::FinancialHistoryScalarValue_format;
using ReferenceFormat = models::FinancialHistoryReferenceValue_format;
using FieldKey = models::FinancialHistoryField;
using Source = models::FinancialHistorySource;
using Action = models::FinancialHistoryAction;
using Reference = models::FinancialHistoryReference;
using Value = models::FinancialHistoryValue;
using ScalarValue = models::FinancialHistoryScalarValue;
using ReferenceValue = models::FinancialHistoryReferenceValue;

struct Field {
    FieldKey Key;
    std::variant<Format, ReferenceFormat> ValueFormat = Format::Text;
    const char* NameKey = nullptr;
};

constexpr std::array kChargeFields{
    Field{FieldKey::LabelId, ReferenceFormat::Reference, "label_name"},
    Field{FieldKey::Direction, Format::Enum},
    Field{FieldKey::CounterpartyId, ReferenceFormat::Reference, "counterparty_name"},
    Field{FieldKey::ContractId, ReferenceFormat::Reference, "contract_number"},
    Field{FieldKey::ShipmentId, ReferenceFormat::Reference},
    Field{FieldKey::TransportationId, ReferenceFormat::Reference},
    Field{FieldKey::QuantityMilli, Format::Quantity}, Field{FieldKey::Unit, Format::Enum},
    Field{FieldKey::PriceMinor, Format::Money}, Field{FieldKey::Currency},
    Field{FieldKey::ServiceDate, Format::Date}, Field{FieldKey::InvoiceCurrency},
    Field{FieldKey::InvoiceRateRateMillionths, Format::Rate},
    Field{FieldKey::InvoiceRateDate, Format::Date},
    Field{FieldKey::InvoiceRateSource, Format::Enum}, Field{FieldKey::PriceMode, Format::Enum},
    Field{FieldKey::VatMode, Format::Enum}, Field{FieldKey::VatRateBasisPoints, Format::Percent},
    Field{FieldKey::NetMinor, Format::Money}, Field{FieldKey::VatMinor, Format::Money},
    Field{FieldKey::TotalMinor, Format::Money}, Field{FieldKey::InvoiceNetMinor, Format::Money},
    Field{FieldKey::InvoiceVatMinor, Format::Money},
    Field{FieldKey::InvoiceTotalMinor, Format::Money}, Field{FieldKey::Note},
    Field{FieldKey::Archived, Format::Boolean}};
constexpr std::array kInvoiceFields{Field{FieldKey::Number},
    Field{FieldKey::Direction, Format::Enum}, Field{FieldKey::InvoiceDate, Format::Date},
    Field{FieldKey::DueDate, Format::Date},
    Field{FieldKey::OwnCompanyId, ReferenceFormat::Reference, "own_company_name"},
    Field{FieldKey::CounterpartyId, ReferenceFormat::Reference, "counterparty_name"},
    Field{FieldKey::OwnBankAccountId, ReferenceFormat::Reference},
    Field{FieldKey::CounterpartyBankAccountId, ReferenceFormat::Reference},
    Field{FieldKey::ContractId, ReferenceFormat::Reference, "contract_number"},
    Field{FieldKey::Currency}, Field{FieldKey::NetMinor, Format::Money},
    Field{FieldKey::VatMinor, Format::Money}, Field{FieldKey::TotalMinor, Format::Money},
    Field{FieldKey::Note}, Field{FieldKey::Archived, Format::Boolean}};
constexpr std::array kPaymentFields{Field{FieldKey::Number}, Field{FieldKey::Kind, Format::Enum},
    Field{FieldKey::PaymentDate, Format::Date},
    Field{FieldKey::OwnCompanyId, ReferenceFormat::Reference, "own_company_name"},
    Field{FieldKey::CounterpartyId, ReferenceFormat::Reference, "counterparty_name"},
    Field{FieldKey::OwnBankAccountId, ReferenceFormat::Reference},
    Field{FieldKey::CounterpartyBankAccountId, ReferenceFormat::Reference},
    Field{FieldKey::Currency}, Field{FieldKey::AmountMinor, Format::Money},
    Field{FieldKey::Purpose}, Field{FieldKey::Note}, Field{FieldKey::Archived, Format::Boolean}};

struct DocumentSnapshot {
    std::optional<std::string> Name;
    std::optional<std::string> Currency;
    bool Archived = false;
    std::map<FieldKey, Value> Fields;
};

struct Snapshot {
    DocumentSnapshot Document;
    std::optional<models::PaymentKind> PaymentKind;
    std::map<boost::uuids::uuid, DocumentSnapshot> Charges;
    std::map<boost::uuids::uuid, std::int64_t> Allocations;
};

// JSONB — формат хранения. Ниже этой границы история работает с типизированными снимками.
// Поля старых редакций могут отсутствовать: не подставляем значения текущей модели документа.
DocumentSnapshot ReadDocumentSnapshot(
    const Json& document, std::span<const Field> fields, const char* name_key) {
    if (!document.IsObject())
        return {};
    DocumentSnapshot result{.Name = document[name_key].As<std::optional<std::string>>(std::nullopt),
        .Currency = document["currency"].As<std::optional<std::string>>(std::nullopt),
        .Archived = document["archived"].As<bool>(false),
        .Fields = {}};
    for (const auto& field : fields) {
        const std::string key{models::EnumValue(field.Key)};
        const auto dot = key.find('.');
        const auto raw = dot == std::string::npos ? document[key]
            : document[key.substr(0, dot)].IsObject()
            ? document[key.substr(0, dot)][key.substr(dot + 1)]
            : Json{};
        if (raw.IsMissing() || raw.IsNull())
            continue;
        if (std::holds_alternative<ReferenceFormat>(field.ValueFormat)) {
            ReferenceValue value{.value = raw.As<boost::uuids::uuid>()};
            if (field.NameKey != nullptr)
                value.display_name =
                    document[field.NameKey].As<std::optional<std::string>>(std::nullopt);
            result.Fields.emplace(field.Key, Value{.value = std::move(value)});
            continue;
        }

        ScalarValue value{.format = std::get<Format>(field.ValueFormat)};
        if (raw.IsString())
            value.value = raw.As<std::string>();
        else if (raw.IsBool())
            value.value = raw.As<bool>() ? "true" : "false";
        else if (raw.IsInt64())
            value.value = std::to_string(raw.As<std::int64_t>());
        else
            continue;
        if (value.format == Format::Money)
            value.currency = document[key.starts_with("invoice_") ? "invoice_currency" : "currency"]
                                 .As<std::optional<std::string>>(std::nullopt);
        result.Fields.emplace(field.Key, Value{.value = std::move(value)});
    }
    return result;
}

Snapshot ReadSnapshot(const Json& snapshot, Source source) {
    Snapshot result;
    switch (source) {
    case Source::ServiceCharge:
        result.Document = ReadDocumentSnapshot(snapshot, kChargeFields, "label_name");
        break;
    case Source::Invoice:
        result.Document = ReadDocumentSnapshot(snapshot["invoice"], kInvoiceFields, "number");
        if (snapshot["charges"].IsArray())
            for (const auto& charge : snapshot["charges"])
                result.Charges.emplace(charge["id"].As<boost::uuids::uuid>(),
                    ReadDocumentSnapshot(charge, kChargeFields, "label_name"));
        break;
    case Source::Payment:
        result.Document = ReadDocumentSnapshot(snapshot["payment"], kPaymentFields, "number");
        if (snapshot["payment"].IsObject() && snapshot["payment"]["kind"].IsString())
            result.PaymentKind = models::ParseEnumScalar(
                snapshot["payment"]["kind"].As<std::string>(), models::PaymentKind{});
        if (snapshot["allocations"].IsArray())
            for (const auto& allocation : snapshot["allocations"])
                result.Allocations.emplace(allocation["invoice_id"].As<boost::uuids::uuid>(),
                    allocation["amount_minor"].As<std::int64_t>(0));
        break;
    }
    return result;
}

bool SameHistoryValue(const Value& left, const Value& right) {
    return std::visit(
        [&](const auto& value) {
            const auto* other = std::get_if<std::decay_t<decltype(value)>>(&right.value);
            if (!other || value.value != other->value)
                return false;
            if constexpr (requires { value.display_name; })
                return value.display_name == other->display_name;
            else
                return true;
        },
        left.value);
}

void AppendFieldChanges(std::vector<models::FinancialHistoryChange>& changes,
    std::span<const Field> fields, const DocumentSnapshot& before, const DocumentSnapshot& after,
    const std::optional<Reference>& subject = std::nullopt) {
    for (const auto& field : fields) {
        const auto old = before.Fields.find(field.Key);
        const auto current = after.Fields.find(field.Key);
        const bool had_value = old != before.Fields.end();
        const bool has_value = current != after.Fields.end();
        if ((!had_value && !has_value) ||
            (had_value && has_value && SameHistoryValue(old->second, current->second)))
            continue;
        changes.push_back({.after = has_value ? std::optional{current->second} : std::nullopt,
            .before = had_value ? std::optional{old->second} : std::nullopt,
            .field = field.Key,
            .subject = subject});
    }
}

void AppendInvoiceChargeChanges(std::vector<models::FinancialHistoryChange>& changes,
    const Snapshot& before, const Snapshot& after) {
    std::set<boost::uuids::uuid> ids;
    for (const auto& [id, charge] : before.Charges)
        ids.insert(id);
    for (const auto& [id, charge] : after.Charges)
        ids.insert(id);
    for (const auto& id : ids) {
        const auto old = before.Charges.find(id);
        const auto current = after.Charges.find(id);
        const bool was = old != before.Charges.end();
        const bool included = current != after.Charges.end();
        const Reference subject{.id = id,
            .name = included ? current->second.Name : old->second.Name,
            .source = Source::ServiceCharge};
        if (was && included) {
            AppendFieldChanges(changes, kChargeFields, old->second, current->second, subject);
        } else {
            const Value linked{.value = ScalarValue{.format = Format::Boolean, .value = "true"}};
            changes.push_back({.after = included ? std::optional{linked} : std::nullopt,
                .before = was ? std::optional{linked} : std::nullopt,
                .field = FieldKey::Charges,
                .subject = subject});
        }
    }
}

std::optional<Value> PaymentAllocationValue(std::int64_t amount, const Snapshot& snapshot) {
    if (amount == 0)
        return std::nullopt;
    return Value{.value = ScalarValue{.currency = snapshot.Document.Currency,
                     .format = Format::Money,
                     .value = std::to_string(amount)}};
}

struct HistoryRecord {
    std::int64_t Id{};
    Source EventSource{};
    boost::uuids::uuid EntityId;
    std::int64_t Revision{};
    std::chrono::system_clock::time_point OccurredAt;
    std::string Actor;
    std::optional<std::string> ActorName;
    Snapshot After;
    std::optional<Snapshot> Before;
};

models::FinancialHistoryEvent BuildEvent(const HistoryRecord& record, Source requested,
    const boost::uuids::uuid& requested_id,
    const std::map<boost::uuids::uuid, std::string>& invoice_names) {
    const auto& after = record.After;
    const Snapshot empty;
    const auto& before = record.Before.has_value() ? record.Before.value() : empty;
    const auto source = record.EventSource;
    const auto document_type = source == Source::ServiceCharge
        ? models::FinancialHistoryDocument::ServiceCharge
        : source == Source::Invoice ? models::FinancialHistoryDocument::Invoice
        : after.PaymentKind.value() == models::PaymentKind::Receipt
        ? models::FinancialHistoryDocument::Receipt
        : models::FinancialHistoryDocument::Disbursement;
    const auto action = record.Revision == 1                   ? Action::Created
        : !record.Before.has_value()                           ? Action::Updated
        : after.Document.Archived && !before.Document.Archived ? Action::Archived
        : !after.Document.Archived && before.Document.Archived ? Action::Restored
                                                               : Action::Updated;
    models::FinancialHistoryEvent event;
    event.id = record.Id;
    event.source = record.EventSource;
    event.entity_id = record.EntityId;
    event.revision = record.Revision;
    event.occurred_at = record.OccurredAt;
    event.actor = record.Actor;
    event.actor_name = record.ActorName;
    event.action = action;
    event.document = document_type;
    event.has_previous = record.Before.has_value();
    if (source == Source::Invoice && requested == Source::ServiceCharge) {
        const bool was = before.Charges.contains(requested_id) && !before.Document.Archived;
        const bool included = after.Charges.contains(requested_id) && !after.Document.Archived;
        event.action = included ? Action::InvoiceLinked : Action::InvoiceUnlinked;
        event.reference = Reference{
            .id = record.EntityId, .name = after.Document.Name, .source = Source::Invoice};
        event.changes.push_back({.after = included
                ? std::optional{Value{.value = ReferenceValue{.display_name = after.Document.Name,
                                          .value = record.EntityId}}}
                : std::nullopt,
            .before = was
                ? std::optional{Value{.value = ReferenceValue{.display_name = before.Document.Name,
                                          .value = record.EntityId}}}
                : std::nullopt,
            .field = FieldKey::Invoice});
        return event;
    }
    // В архивном платеже распределения сохранены в снимке, но уже не оплачивают счета.
    const auto allocated = [](const Snapshot& snapshot, const boost::uuids::uuid& invoice) {
        return !snapshot.Document.Archived && snapshot.Allocations.contains(invoice)
            ? snapshot.Allocations.at(invoice)
            : std::int64_t{0};
    };
    if (source == Source::Payment && requested == Source::Invoice) {
        const auto old = allocated(before, requested_id);
        const auto current = allocated(after, requested_id);
        event.action = current == 0 ? Action::PaymentUnallocated
            : old == 0              ? Action::PaymentAllocated
                                    : Action::PaymentReallocated;
        event.reference = Reference{
            .id = record.EntityId, .name = after.Document.Name, .source = Source::Payment};
        event.changes.push_back({.after = PaymentAllocationValue(current, after),
            .before = PaymentAllocationValue(old, before),
            .field = FieldKey::Allocation});
        return event;
    }
    if (source == Source::ServiceCharge)
        AppendFieldChanges(event.changes, kChargeFields, before.Document, after.Document);
    if (source == Source::Invoice) {
        AppendFieldChanges(event.changes, kInvoiceFields, before.Document, after.Document);
        AppendInvoiceChargeChanges(event.changes, before, after);
    }
    if (source == Source::Payment) {
        AppendFieldChanges(event.changes, kPaymentFields, before.Document, after.Document);
        std::set<boost::uuids::uuid> ids;
        for (const auto& [id, amount] : before.Allocations)
            ids.insert(id);
        for (const auto& [id, amount] : after.Allocations)
            ids.insert(id);
        for (const auto& id : ids) {
            const auto old = allocated(before, id);
            const auto current = allocated(after, id);
            if (old == current)
                continue;
            const auto name = invoice_names.find(id);
            event.changes.push_back({.after = PaymentAllocationValue(current, after),
                .before = PaymentAllocationValue(old, before),
                .field = FieldKey::Allocation,
                .subject = Reference{.id = id,
                    .name =
                        name == invoice_names.end() ? std::nullopt : std::optional{name->second},
                    .source = Source::Invoice}});
        }
    }
    return event;
}

}  // namespace

namespace finance {

FinancialHistoryComponent::FinancialHistoryComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::FinancialHistoryResponse FinancialHistoryComponent::GetHistory(
    const boost::uuids::uuid& organization, const models::FinancialHistoryRequest& body,
    models::FinancialHistorySource source, const models::FinancialHistoryAccess& access) const {
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (!storage::history::Exists(transaction, source, organization, body.id))
        throw ApiError<404>{"not_found", "Документ не найден в организации"};
    // Связанные документы попадают в историю, только если их можно читать.
    const auto read = [&](const auto& history) {
        return platform::audit::List(
            transaction, organization, history, body.id, body.before, body.limit + 1);
    };
    const auto entries = source == Source::Payment ? read(audit::kPaymentHistory)
        : source == Source::Invoice
        ? (access.IncludeRelatedEvents ? read(audit::kInvoiceWithPaymentsHistory)
                                       : read(audit::kInvoiceHistory))
        : (access.IncludeRelatedEvents ? read(audit::kServiceChargeWithInvoicesHistory)
                                       : read(audit::kServiceChargeHistory));
    std::vector<HistoryRecord> history;
    history.reserve(entries.size());
    std::set<boost::uuids::uuid> invoice_ids;
    const bool load_invoice_names = source == Source::Payment && access.IncludeInvoiceNames;
    for (const auto& row : entries) {
        const auto event_source = models::ParseEnumScalar(row.Entity, Source{});
        HistoryRecord record{.Id = row.Id,
            .EventSource = event_source,
            .EntityId = row.EntityId,
            .Revision = row.Revision.value_or(0),
            .OccurredAt = row.OccurredAt.GetUnderlying(),
            .Actor = row.Actor,
            .ActorName = row.ActorName.empty() ? std::nullopt : std::optional{row.ActorName},
            .After = ReadSnapshot(row.After, event_source),
            .Before = std::nullopt};
        if (row.Before.has_value() && !row.Before.value().IsNull())
            record.Before = ReadSnapshot(row.Before.value(), event_source);
        if (load_invoice_names) {
            for (const auto& [id, amount] : record.After.Allocations)
                invoice_ids.insert(id);
            if (record.Before.has_value())
                for (const auto& [id, amount] : record.Before.value().Allocations)
                    invoice_ids.insert(id);
        }
        history.push_back(std::move(record));
    }
    const auto invoice_names =
        storage::history::InvoiceNumbers(transaction, organization, invoice_ids);
    transaction.Commit();
    models::FinancialHistoryResponse result;
    for (const auto& record : history) {
        if (result.items.size() == static_cast<std::size_t>(body.limit))
            break;
        result.items.push_back(BuildEvent(record, source, body.id, invoice_names));
    }
    if (history.size() > static_cast<std::size_t>(body.limit))
        result.next_before = result.items.back().id;
    return result;
}
}  // namespace finance
