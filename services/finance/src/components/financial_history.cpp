#include <boost/uuid/uuid_io.hpp>
#include <components/financial_history.hpp>
#include <domain/audit.hpp>
#include <map>
#include <openapi/models.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <set>
#include <storage/history.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json/inline.hpp>
#include <userver/formats/json/value.hpp>
#include <userver/storages/postgres/component.hpp>

namespace {
namespace models = finance::models;
namespace audit = finance::audit;
namespace pg = userver::storages::postgres;

using Json = userver::formats::json::Value;
using Kind = platform::audit::ValueKind;
using Field = platform::audit::HistoryField;
using platform::audit::Change;
using platform::audit::Subject;

constexpr Field kInvoice{.Name = "invoice", .Kind = Kind::Ref, .Lookup = "invoices"};
constexpr Field kAllocation{.Name = "allocation", .Kind = Kind::Money, .Scale = 2};

std::string Id(const boost::uuids::uuid& id) {
    return boost::uuids::to_string(id);
}

bool Archived(const Json& document) {
    return document.IsObject() && document["archived"].As<bool>(false);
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

std::int64_t Allocated(const Json& snapshot, const std::string& invoice) {
    const auto allocations = Allocations(snapshot);
    const auto found = allocations.find(invoice);
    return found == allocations.end() ? std::int64_t{0} : found->second;
}

std::vector<std::string> Money(std::int64_t amount, const Json& snapshot) {
    if (amount == 0)
        return {};
    const auto payment = snapshot["payment"];
    const auto currency = payment.IsObject() ? payment["currency"].As<std::string>("") : "";
    return {std::to_string(amount) + (currency.empty() ? "" : " " + currency)};
}

// Изменения, которые не выводятся из полей снимка: для услуги — включение в счёт, для
// счёта — оплата платежом, для платежа — распределение по счетам.
struct RelatedChanges {
    std::string_view History;
    std::string Requested;

    void operator()(const platform::audit::Entry& entry, models::HistoryEvent&,
        std::vector<Change>& changes) const {
        const auto before = platform::audit::ReliableBefore(entry);
        const auto previous = before.value_or(userver::formats::json::MakeObject());
        const auto& after = entry.After;
        if (entry.Entity == audit::kInvoice.Name && History == audit::kServiceCharge.Name) {
            const auto contains = [&](const Json& snapshot) {
                if (Archived(snapshot["invoice"]) || !snapshot["charges"].IsArray())
                    return false;
                for (const auto& charge : snapshot["charges"])
                    if (charge["id"].As<std::string>() == Requested)
                        return true;
                return false;
            };
            const auto invoice = Id(entry.EntityId);
            changes.push_back({.Field = &kInvoice,
                .Before = contains(previous) ? std::vector{invoice} : std::vector<std::string>{},
                .After = contains(after) ? std::vector{invoice} : std::vector<std::string>{}});
        } else if (entry.Entity == audit::kPayment.Name && History == audit::kInvoice.Name) {
            changes.push_back({.Field = &kAllocation,
                .Before = Money(Allocated(previous, Requested), previous),
                .After = Money(Allocated(after, Requested), after),
                .On = Subject{.Entity = "payment", .Id = Id(entry.EntityId)}});
        } else if (entry.Entity == audit::kPayment.Name && History == audit::kPayment.Name) {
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
                if (was != now)
                    changes.push_back({.Field = &kAllocation,
                        .Before = Money(was, previous),
                        .After = Money(now, after),
                        .On = Subject{.Entity = "invoice", .Id = id}});
            }
        }
    }
};

}  // namespace

namespace finance {

FinancialHistoryComponent::FinancialHistoryComponent(
    const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-finance").GetCluster()) {}

models::FinancialHistoryResponse FinancialHistoryComponent::GetHistory(
    const boost::uuids::uuid& organization, const models::HistoryRequest& body,
    models::FinancialHistorySource source, bool include_related) const {
    using Source = models::FinancialHistorySource;
    auto transaction =
        cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    if (!storage::history::Exists(transaction, source, organization, body.id))
        throw platform::ApiError<404>{"not_found", "Документ не найден в организации"};
    // Связанные документы попадают в историю, только если их можно читать.
    const auto read = [&](const auto& history) {
        return history.template Read<models::HistoryEvent>(transaction, organization, body,
            RelatedChanges{.History = history.Entity, .Requested = Id(body.id)});
    };
    models::FinancialHistoryResponse result;
    result.items = source == Source::Payment ? read(audit::kPaymentHistory)
        : source == Source::Invoice
        ? (include_related ? read(audit::kInvoiceWithPaymentsHistory)
                           : read(audit::kInvoiceHistory))
        : (include_related ? read(audit::kServiceChargeWithInvoicesHistory)
                           : read(audit::kServiceChargeHistory));
    transaction.Commit();
    return result;
}
}  // namespace finance
