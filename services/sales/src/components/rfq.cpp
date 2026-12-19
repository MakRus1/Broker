#include <algorithm>
#include <components/rfq.hpp>
#include <components/rfq_rules.hpp>
#include <domain/audit.hpp>
#include <domain/inquiry.hpp>
#include <events/shipment_command.hpp>
#include <map>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <set>
#include <storage/inquiries.hpp>
#include <storage/rfqs.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/boost_uuid4.hpp>
#include <userver/utils/text_light.hpp>
#include <utility>
#include <vector>

namespace sales {
namespace pg = userver::storages::postgres;

RfqComponent::RfqComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      organizations_(context.FindComponent<clients::organizations::Component>().GetClient()),
      finance_(context.FindComponent<clients::finance::Component>().GetClient()) {}

models::Rfq RfqComponent::FindRfq(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {
    return storage::rfqs::Find(cluster_, organization, id);
}

std::vector<models::Rfq> RfqComponent::ListRfqs(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id) const {
    return storage::rfqs::List(cluster_, organization, inquiry_id);
}

void RfqComponent::PrepareRfq(const boost::uuids::uuid& organization, std::string_view token,
    const models::Inquiry& inquiry, models::RfqInput& input) const try {
    auto party =
        counterparties_.ApiV1CounterpartiesGet({.body = {.id = inquiry.customer_id}}, token)
            .counterparty;
    if (party.archived)
        throw platform::ApiError<409>{"archived_customer", "Выберите действующего клиента"};
    const auto employees =
        organizations_.ApiOrganizationsEmployeesList({.body = {.limit = 1,
                                                          .organization_id = organization,
                                                          .subject = input.responsible_subject}},
            token);
    if (employees.items.empty())
        throw platform::ApiError<400>{
            "invalid_manager", "Выберите действующего сотрудника организации"};

    std::set<boost::uuids::uuid> supplier_ids;
    for (const auto& quote : input.quotes)
        supplier_ids.insert(quote.supplier_id);

    std::map<boost::uuids::uuid, clients::counterparties::models::Counterparty> suppliers;
    if (supplier_ids.erase(inquiry.customer_id))
        suppliers.emplace(inquiry.customer_id, std::move(party));
    if (!supplier_ids.empty()) {
        // В RFQ до 100 котировок, все уникальные поставщики помещаются на одну страницу.
        std::vector<std::string> values;
        values.reserve(supplier_ids.size());
        for (const auto& id : supplier_ids)
            values.push_back(userver::utils::ToString(id));
        std::vector<clients::counterparties::models::RegistryFilter> filters{
            {.field = "id", .values = std::move(values)}};
        auto page = counterparties_.ApiV1CounterpartiesList(
            {.body = {.filters = std::move(filters),
                 .limit = static_cast<std::int64_t>(supplier_ids.size())}},
            token);
        for (auto& supplier : page.items)
            suppliers.emplace(supplier.id, std::move(supplier));
    }

    std::map<boost::uuids::uuid, std::string> labels;
    for (auto& quote : input.quotes) {
        const auto supplier = suppliers.find(quote.supplier_id);
        if (supplier == suppliers.end())
            throw platform::ApiError<404>{
                "reference_not_found", "Связанный объект не найден в организации"};
        if (supplier->second.archived)
            throw platform::ApiError<400>{"archived_supplier", "Поставщик в архиве"};
        quote.supplier_name = supplier->second.name;
        for (auto& line : quote.lines) {
            if (!labels.contains(line.label_id)) {
                const auto label =
                    finance_.ApiV1FinancialLabelsGet({.body = {.id = line.label_id}}, token).label;
                if (label.archived ||
                    label.direction == clients::finance::models::FinancialLabelDirection::Income)
                    throw platform::ApiError<400>{"invalid_label", "Выберите метку для расхода"};
                labels.emplace(line.label_id, label.name);
            }
            line.label_name = labels.at(line.label_id);
        }
    }
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"reference_forbidden", "Нет доступа к справочникам котировок"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{
        "reference_not_found", "Связанный объект не найден в организации"};
}

models::Rfq RfqComponent::SaveRfq(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveRfqRequest& request,
    models::RfqInput input) const {
    const auto expected = request.expected_revision;

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inquiry = storage::inquiries::Lock(transaction, organization, input.inquiry_id);
    domain::RequireEditable(inquiry);
    const auto segment = std::find_if(inquiry.route_segments.begin(), inquiry.route_segments.end(),
        [&](const auto& value) { return value.id == input.route_segment_id; });
    if (segment == inquiry.route_segments.end())
        throw platform::ApiError<400>{"wrong_segment", "Участок не принадлежит входящему запросу"};
    const auto previous = storage::rfqs::FindIfExists(transaction, organization, input.id);
    if ((previous ? previous->revision : 0) != expected ||
        (previous && previous->input.inquiry_id != input.inquiry_id))
        throw platform::ApiError<409>{
            "revision_conflict", "Запрос ставок изменён. Откройте его заново"};
    if (!previous && storage::rfqs::Count(transaction, organization, input.inquiry_id) >= 100)
        throw platform::ApiError<409>{"rfq_limit", "Во входящем запросе уже 100 запросов ставок"};
    models::Rfq value{.input = std::move(input),
        .inquiry_number = inquiry.number,
        .revision = expected + 1,
        .route_segment = *segment};

    if (!storage::rfqs::Save(transaction, organization, value, expected))
        throw platform::ApiError<409>{"revision_conflict", "Запрос ставок изменён"};
    platform::audit::Record(transaction, organization, identity,
        previous ? audit::kUpdateRfq : audit::kCreateRfq, value.input.id, value.revision, request,
        value);
    namespace events = clients::notifications::models;
    const auto payload = [&](const std::string& recipient) {
        return events::RfqNotificationPayload{.actor_subject = identity.Subject,
            .recipient_issuer = identity.Issuer,
            .recipient_subject = recipient,
            .revision = value.revision,
            .rfq_id = value.input.id,
            .rfq_title = value.input.title};
    };
    if (!previous || previous->input.responsible_subject != value.input.responsible_subject) {
        const auto id = "rfq-assigned:" + userver::utils::ToString(value.input.id) + ":" +
            std::to_string(value.revision);
        const events::PublishedEvent event{
            .value = events::RfqAssigned{.id = id,
                .organization_id = organization,
                .payload = payload(value.input.responsible_subject)}};
        platform::outbox::Enqueue(transaction, kPublishNotification, id, event);
    }
    if (value.input.status == models::RfqStatus::Ready &&
        (!previous || previous->input.status != models::RfqStatus::Ready)) {
        const auto id = "rfq-ready:" + userver::utils::ToString(value.input.id) + ":" +
            std::to_string(value.revision);
        const events::PublishedEvent event{.value = events::RfqReady{.id = id,
                                               .organization_id = organization,
                                               .payload = payload(inquiry.manager_subject)}};
        platform::outbox::Enqueue(transaction, kPublishNotification, id, event);
    }

    transaction.Commit();
    return value;
}

models::ProposalSuggestionResult RfqComponent::SuggestMinimumPurchase(
    const models::Inquiry& inquiry, userver::utils::datetime::Date date,
    std::string_view token) const try {
    const auto items =
        rfq_rules::CurrentRfqs(inquiry, ListRfqs(inquiry.organization_id, inquiry.id));
    const auto currency = finance_.ApiV1FinanceSettingsGet({}, token).reporting_currency;
    std::set<std::string> currencies;
    for (const auto& rfq : items)
        for (const auto& quote : rfq.input.quotes) {
            if (quote.valid_until && *quote.valid_until < date)
                continue;
            for (const auto& line : quote.lines)
                currencies.insert(line.price.currency);
        }
    std::map<std::string, std::int64_t> rates;
    for (const auto& source : currencies)
        rates[source] = source == currency
            ? 1000000
            : finance_
                  .ApiV1ExchangeRatesGet(
                      {.body = {.date = date, .from_currency = source, .to_currency = currency}},
                      token)
                  .rate_millionths;
    return rfq_rules::SuggestMinimumPurchase(inquiry, items, date, currency, rates);
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"reference_forbidden", "Нет доступа к справочникам расчёта"};
}
}  // namespace sales
