#include <array>
#include <audit/actions.hpp>
#include <boost/uuid/uuid_io.hpp>
#include <components/financial_history.hpp>
#include <map>
#include <models/errors.hpp>
#include <openapi/models.hpp>
#include <platform/audit/changes.hpp>
#include <platform/db.hpp>
#include <set>
#include <span>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json/inline.hpp>
#include <userver/formats/json/value.hpp>
#include <userver/formats/parse/boost_uuid.hpp>
#include <userver/storages/postgres/component.hpp>

namespace {
namespace models = finance::models;
namespace pg = userver::storages::postgres;
using finance::ApiError;

using Json = userver::formats::json::Value;
using Source = models::FinancialHistorySource;
using Kind = platform::audit::ValueKind;
using Field = platform::audit::HistoryField;
using platform::audit::Change;
using platform::audit::Subject;

// Поля документов в истории; подписи и формат значений выбирает фронт. Суммы — в минимальных
// единицах вместе с валютой, количество — в тысячных, курс — в миллионных, ставка НДС — в
// сотых процента.
constexpr std::array<Field, 26> kChargeFields{{
    {.Name = "label_id", .Kind = Kind::Ref, .Lookup = "financial_labels"},
    {.Name = "direction", .Kind = Kind::Code},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "contract_id", .Kind = Kind::Ref, .Lookup = "contracts"},
    {.Name = "shipment_id", .Kind = Kind::Ref, .Lookup = "shipments"},
    {.Name = "transportation_id", .Kind = Kind::Ref, .Lookup = "transportations"},
    {.Name = "quantity_milli", .Kind = Kind::Number, .Scale = 3},
    {.Name = "unit", .Kind = Kind::Code},
    {.Name = "price_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "service_date", .Kind = Kind::Date},
    {.Name = "invoice_currency", .Kind = Kind::Code},
    {.Name = "invoice_rate.rate_millionths", .Kind = Kind::Number, .Scale = 6},
    {.Name = "invoice_rate.date", .Kind = Kind::Date},
    {.Name = "invoice_rate.source", .Kind = Kind::Code},
    {.Name = "price_mode", .Kind = Kind::Code},
    {.Name = "vat_mode", .Kind = Kind::Code},
    {.Name = "vat_rate_basis_points", .Kind = Kind::Number, .Scale = 2},
    {.Name = "net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "total_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "invoice_net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "invoice_currency"},
    {.Name = "invoice_vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "invoice_currency"},
    {.Name = "invoice_total_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "invoice_currency"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
}};
constexpr std::array<Field, 15> kInvoiceFields{{
    {.Name = "number"},
    {.Name = "direction", .Kind = Kind::Code},
    {.Name = "invoice_date", .Kind = Kind::Date},
    {.Name = "due_date", .Kind = Kind::Date},
    {.Name = "own_company_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "own_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "counterparty_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "contract_id", .Kind = Kind::Ref, .Lookup = "contracts"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "net_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "vat_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "total_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
}};
constexpr std::array<Field, 12> kPaymentFields{{
    {.Name = "number"},
    {.Name = "kind", .Kind = Kind::Code},
    {.Name = "payment_date", .Kind = Kind::Date},
    {.Name = "own_company_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "own_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "counterparty_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "amount_minor", .Kind = Kind::Money, .Scale = 2, .Currency = "currency"},
    {.Name = "purpose"},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
}};
// Изменения, которые не являются полем снимка документа.
constexpr Field kIncluded{.Name = "included", .Kind = Kind::Flag};
constexpr Field kInvoice{.Name = "invoice", .Kind = Kind::Ref, .Lookup = "invoices"};
constexpr Field kAllocation{.Name = "allocation", .Kind = Kind::Money, .Scale = 2};

std::string Id(const boost::uuids::uuid& id) {
    return boost::uuids::to_string(id);
}

// Документ из снимка журнала: у счёта и платежа снимок вложен рядом с услугами и
// распределениями.
Json Document(const Json& snapshot, Source source) {
    switch (source) {
    case Source::ServiceCharge:
        return snapshot;
    case Source::Invoice:
        return snapshot["invoice"];
    case Source::Payment:
        return snapshot["payment"];
    }
    return snapshot;
}

bool Archived(const Json& document) {
    return document.IsObject() && document["archived"].As<bool>(false);
}

std::map<std::string, Json> Charges(const Json& snapshot) {
    std::map<std::string, Json> result;
    if (snapshot["charges"].IsArray())
        for (const auto& charge : snapshot["charges"])
            result.emplace(charge["id"].As<std::string>(), charge);
    return result;
}

// Распределения платежа по счетам; архивный платёж счета уже не оплачивает.
std::map<std::string, std::int64_t> Allocations(const Json& snapshot) {
    std::map<std::string, std::int64_t> result;
    if (Archived(snapshot["payment"]) || !snapshot["allocations"].IsArray())
        return result;
    for (const auto& allocation : snapshot["allocations"])
        result.emplace(allocation["invoice_id"].As<std::string>(),
            allocation["amount_minor"].As<std::int64_t>(0));
    return result;
}

std::vector<std::string> Money(std::int64_t amount, const Json& snapshot) {
    if (amount == 0)
        return {};
    const auto payment = snapshot["payment"];
    const auto currency = payment.IsObject() ? payment["currency"].As<std::string>("") : "";
    return {std::to_string(amount) + (currency.empty() ? "" : " " + currency)};
}

std::vector<std::string> Flag(bool value) {
    return {value ? "true" : "false"};
}

// Изменения события: поля документа, а у связанных записей — что изменилось для документа,
// историю которого читают (включение услуги в счёт, оплата счёта платежом).
std::vector<Change> EventChanges(const platform::audit::Entry& row, Source source, Source requested,
    const std::string& requested_id) {
    const auto before = platform::audit::ReliableBefore(row);
    const auto& after = row.After;
    const auto empty = userver::formats::json::MakeObject();
    const auto& previous = before.has_value() ? before.value() : empty;
    std::vector<Change> changes;
    if (source == Source::Invoice && requested == Source::ServiceCharge) {
        const auto contains = [&](const Json& snapshot) {
            return !Archived(snapshot["invoice"]) && Charges(snapshot).contains(requested_id);
        };
        const auto invoice = Id(row.EntityId);
        changes.push_back({.Field = &kInvoice,
            .Before = contains(previous) ? std::vector{invoice} : std::vector<std::string>{},
            .After = contains(after) ? std::vector{invoice} : std::vector<std::string>{}});
        return changes;
    }
    if (source == Source::Payment && requested == Source::Invoice) {
        const auto allocated = [&](const Json& snapshot) {
            const auto allocations = Allocations(snapshot);
            const auto found = allocations.find(requested_id);
            return found == allocations.end() ? std::int64_t{0} : found->second;
        };
        changes.push_back({.Field = &kAllocation,
            .Before = Money(allocated(previous), previous),
            .After = Money(allocated(after), after),
            .On = Subject{.Entity = "payment", .Id = Id(row.EntityId)}});
        return changes;
    }
    const auto document_before =
        before.has_value() ? std::optional<Json>{Document(before.value(), source)} : std::nullopt;
    const std::span<const Field> fields = source == Source::ServiceCharge
        ? std::span<const Field>{kChargeFields}
        : source == Source::Invoice ? std::span<const Field>{kInvoiceFields}
                                    : std::span<const Field>{kPaymentFields};
    changes = platform::audit::Diff(fields, document_before, Document(after, source));
    if (source == Source::Invoice) {
        const auto old = Charges(previous);
        const auto current = Charges(after);
        std::set<std::string> ids;
        for (const auto& [id, charge] : old)
            ids.insert(id);
        for (const auto& [id, charge] : current)
            ids.insert(id);
        for (const auto& id : ids) {
            const Subject on{.Entity = "service_charge", .Id = id};
            const auto was = old.find(id);
            const auto now = current.find(id);
            if (was != old.end() && now != current.end()) {
                auto charge = platform::audit::Diff(kChargeFields, was->second, now->second, on);
                changes.insert(changes.end(), std::make_move_iterator(charge.begin()),
                    std::make_move_iterator(charge.end()));
                continue;
            }
            changes.push_back({.Field = &kIncluded,
                .Before = Flag(was != old.end()),
                .After = Flag(now != current.end()),
                .On = on});
        }
    }
    if (source == Source::Payment) {
        const auto old = Allocations(previous);
        const auto current = Allocations(after);
        std::set<std::string> ids;
        for (const auto& [id, amount] : old)
            ids.insert(id);
        for (const auto& [id, amount] : current)
            ids.insert(id);
        for (const auto& id : ids) {
            const auto was = old.contains(id) ? old.at(id) : std::int64_t{0};
            const auto now = current.contains(id) ? current.at(id) : std::int64_t{0};
            if (was == now)
                continue;
            changes.push_back({.Field = &kAllocation,
                .Before = Money(was, previous),
                .After = Money(now, after),
                .On = Subject{.Entity = "invoice", .Id = id}});
        }
    }
    return changes;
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
            transaction, organization, history, body.id, body.before, body.limit);
    };
    const auto entries = source == Source::Payment ? read(audit::kPaymentHistory)
        : source == Source::Invoice
        ? (access.IncludeRelatedEvents ? read(audit::kInvoiceWithPaymentsHistory)
                                       : read(audit::kInvoiceHistory))
        : (access.IncludeRelatedEvents ? read(audit::kServiceChargeWithInvoicesHistory)
                                       : read(audit::kServiceChargeHistory));
    transaction.Commit();
    const auto requested_id = Id(body.id);
    models::FinancialHistoryResponse result;
    result.items.reserve(entries.size());
    for (const auto& row : entries) {
        const auto entity = models::ParseEnumScalar(row.Entity, Source{});
        models::FinancialHistoryEvent event;
        event.id = row.Id;
        event.entity = entity;
        event.entity_id = row.EntityId;
        event.action = row.Action;
        event.actor = row.Actor;
        if (!row.ActorName.empty())
            event.actor_name = row.ActorName;
        event.occurred_at = row.OccurredAt.GetUnderlying();
        event.revision = row.Revision.value_or(0);
        event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
            EventChanges(row, entity, source, requested_id));
        result.items.push_back(std::move(event));
    }
    return result;
}
}  // namespace finance
