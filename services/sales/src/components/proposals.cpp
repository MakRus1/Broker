#include <algorithm>
#include <components/proposals.hpp>
#include <components/rfq_rules.hpp>
#include <domain/audit.hpp>
#include <domain/inquiry.hpp>
#include <map>
#include <platform/calendar_date.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <set>
#include <storage/inquiries.hpp>
#include <storage/proposals.hpp>
#include <storage/rfqs.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/boost_uuid4.hpp>
#include <userver/utils/text_light.hpp>
#include <vector>

namespace sales {
namespace pg = userver::storages::postgres;

namespace {
template <typename Filter>
std::vector<Filter> FilterByIds(const std::set<boost::uuids::uuid>& ids) {
    std::vector<std::string> values;
    values.reserve(ids.size());
    for (const auto& id : ids)
        values.push_back(userver::utils::ToString(id));
    return {{.field = "id", .values = std::move(values)}};
}
}  // namespace

ProposalsComponent::ProposalsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()),
      finance_(context.FindComponent<clients::finance::Component>().GetClient()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()) {}

models::ProposalCalculation ProposalsComponent::PrepareProposalCalculation(
    const boost::uuids::uuid& organization, std::string_view token, const models::Inquiry& inquiry,
    models::ProposalInput& input) const try {
    const auto settings = finance_.ApiV1FinanceSettingsGet({}, token);
    const auto customer =
        counterparties_.ApiV1CounterpartiesGet({.body = {.id = inquiry.customer_id}}, token)
            .counterparty;
    models::ProposalCalculation data{.InquiryRevision = inquiry.revision,
        .CustomerName = customer.name,
        .ReportingCurrency = settings.reporting_currency};
    // Котировку берём только из текущей редакции RFQ: в строку копируются цена, поставщик
    // и срок действия, поэтому старые редакции потом не нужны.
    std::map<boost::uuids::uuid, models::Rfq> rfqs;
    for (auto& rfq : storage::rfqs::List(cluster_, organization, inquiry.id))
        rfqs.emplace(rfq.input.id, std::move(rfq));
    std::set<boost::uuids::uuid> label_ids, supplier_ids;
    std::set<std::pair<boost::uuids::uuid, boost::uuids::uuid>> quoted_services;
    for (auto& line : input.lines) {
        if (line.quote_source.has_value()) {
            const auto& source = line.quote_source.value();
            const auto rfq = rfqs.find(source.rfq_id);
            if (rfq == rfqs.end())
                throw platform::ApiError<400>{
                    "wrong_quote_source", "Выберите готовую котировку этого запроса"};
            if (rfq->second.revision != source.revision)
                throw platform::ApiError<409>{
                    "rfq_changed", "Запрос ставок обновлён. Обновите строки предложения"};
            rfq_rules::ApplyQuote(input, inquiry, rfq->second, line);
            if (!quoted_services.emplace(rfq->second.input.route_segment_id, line.label_id).second)
                throw platform::ApiError<400>{
                    "duplicate_quote_service", "Выберите один вариант услуги на участке маршрута"};
        }
        label_ids.insert(line.label_id);
        if (line.supplier_id.has_value())
            supplier_ids.insert(line.supplier_id.value());
    }

    // В предложении до 100 строк, каждый набор идентификаторов помещается в одну страницу.
    auto page = finance_.ApiV1FinancialLabelsList(
        {.body = {.filters = FilterByIds<clients::finance::models::RegistryFilter>(label_ids),
             .limit = static_cast<std::int64_t>(label_ids.size())}},
        token);
    std::map<boost::uuids::uuid, clients::finance::models::FinancialLabel> labels;
    for (auto& label : page.items)
        labels.emplace(label.id, std::move(label));
    for (const auto& line : input.lines) {
        const auto found = labels.find(line.label_id);
        if (found == labels.end())
            throw platform::ApiError<404>{
                "reference_not_found", "Связанный объект не найден в организации"};
        const auto& label = found->second;
        if (label.archived ||
            label.direction == clients::finance::models::FinancialLabelDirection::Expense ||
            (line.purchase.has_value() &&
                label.direction != clients::finance::models::FinancialLabelDirection::Both))
            throw platform::ApiError<400>{
                "invalid_label", "Выберите действующую метку, подходящую для дохода и расхода"};
        data.LabelNames.emplace(line.label_id, label.name);
    }

    if (!supplier_ids.empty()) {
        const auto suppliers = counterparties_.ApiV1CounterpartiesList(
            {.body = {.filters = FilterByIds<clients::counterparties::models::RegistryFilter>(
                          supplier_ids),
                 .limit = static_cast<std::int64_t>(supplier_ids.size())}},
            token);
        for (const auto& supplier : suppliers.items) {
            if (!supplier_ids.erase(supplier.id))
                continue;
            if (supplier.archived)
                throw platform::ApiError<400>{"archived_supplier", "Поставщик находится в архиве"};
            data.SupplierNames.emplace(supplier.id, supplier.name);
        }
        if (!supplier_ids.empty())
            throw platform::ApiError<404>{
                "reference_not_found", "Связанный объект не найден в организации"};
    }

    std::set<std::string> currencies;
    for (const auto& line : input.lines) {
        currencies.insert(line.sale.currency);
        if (line.purchase.has_value())
            currencies.insert(line.purchase.value().currency);
    }
    for (const auto& currency : currencies) {
        data.Rates[currency] = currency == data.ReportingCurrency
            ? 1000000
            : finance_
                  .ApiV1ExchangeRatesGet({.body = {.date = input.calculation_date,
                                              .from_currency = currency,
                                              .to_currency = data.ReportingCurrency}},
                      token)
                  .rate_millionths;
    }
    return data;
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"reference_forbidden", "Нет доступа к справочникам расчёта"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{
        "reference_not_found", "Связанный объект не найден в организации"};
}

models::Proposal ProposalsComponent::SaveProposal(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveProposalRequest& request,
    models::Proposal value) const {
    const auto expected_revision = request.expected_revision;

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inquiry =
        storage::inquiries::Lock(transaction, organization, value.input.inquiry_id);
    domain::RequireEditable(inquiry);
    if (inquiry.revision != value.inquiry_revision)
        throw platform::ApiError<409>{
            "inquiry_changed", "Входящий запрос изменился во время расчёта"};
    for (const auto& line : value.input.lines) {
        if (line.route_segment_id &&
            std::none_of(inquiry.route_segments.begin(), inquiry.route_segments.end(),
                [&](const auto& segment) { return segment.id == *line.route_segment_id; }))
            throw platform::ApiError<400>{"wrong_segment", "Участок не принадлежит запросу"};
    }
    if (expected_revision != 0) {
        const auto previous = storage::proposals::Find(transaction, organization, value.input.id);
        if (previous.status != models::ProposalStatus::Draft)
            throw platform::ApiError<409>{
                "proposal_frozen", "Создайте новый вариант на основе согласованной версии"};
    } else if (storage::proposals::Count(transaction, organization, value.input.inquiry_id) >= 100)
        throw platform::ApiError<409>{"proposal_limit", "В запросе уже 100 вариантов предложения"};
    value.revision = expected_revision + 1;
    if (!storage::proposals::Save(transaction, organization, value, expected_revision))
        throw platform::ApiError<409>{
            "revision_conflict", "Предложение изменено. Откройте его заново"};
    platform::audit::Record(transaction, organization, identity,
        expected_revision == 0 ? audit::kCreateProposal : audit::kUpdateProposal, value.input.id,
        value.revision, request, value);

    transaction.Commit();
    return value;
}

std::vector<models::Proposal> ProposalsComponent::ListProposals(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id) const {
    return storage::proposals::List(cluster_, organization, inquiry_id);
}

models::Proposal ProposalsComponent::ApplyProposalAction(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::ProposalActionRequest& request) const {
    const auto before = storage::proposals::Find(cluster_, organization, request.id);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inquiry =
        storage::inquiries::Lock(transaction, organization, before.input.inquiry_id);
    domain::RequireEditable(inquiry);
    auto value = storage::proposals::Find(transaction, organization, request.id);
    if (value.revision != request.expected_revision || value.revision != before.revision)
        throw platform::ApiError<409>{"revision_conflict", "Предложение изменено"};
    const bool has_cargo_description = inquiry.cargo_description &&
        !userver::utils::text::Trim(*inquiry.cargo_description).empty();
    if (inquiry.revision != value.inquiry_revision)
        throw platform::ApiError<409>{
            "inquiry_changed", "Запрос изменился после расчёта. Создайте копию предложения"};
    const auto today = platform::CurrentUtcDate();
    if (value.input.valid_until && *value.input.valid_until < today)
        throw platform::ApiError<400>{
            "proposal_expired", "Срок действия предложения истёк. Обновите расчёт"};

    // Срок котировки скопирован в строку при расчёте.
    for (const auto& line : value.input.lines)
        if (line.quote_source && line.quote_source->valid_until &&
            *line.quote_source->valid_until < today)
            throw platform::ApiError<400>{
                "quote_expired", "Срок действия котировки истёк. Обновите расчёт"};

    if (!has_cargo_description)
        throw platform::ApiError<400>{
            "cargo_required", "Перед предложением клиенту опишите груз во входящем запросе"};
    if (request.action == models::ProposalActionRequest_action::Offer) {
        if (value.status != models::ProposalStatus::Draft)
            throw platform::ApiError<409>{"invalid_status", "Предложение уже зафиксировано"};
        value.status = models::ProposalStatus::Offered;
    } else {
        if (value.status != models::ProposalStatus::Offered)
            throw platform::ApiError<409>{
                "invalid_status", "Сначала зафиксируйте предложение клиенту"};
        for (const auto& line : value.input.lines)
            if (line.purchase && !line.supplier_id)
                throw platform::ApiError<400>{
                    "supplier_required", "Для переноса закупки укажите поставщика"};
        value.status = models::ProposalStatus::Accepted;
    }
    ++value.revision;
    if (!storage::proposals::Save(transaction, organization, value, request.expected_revision))
        throw platform::ApiError<409>{
            "revision_conflict", "Предложение изменено. Откройте его заново"};
    platform::audit::Record(transaction, organization, identity,
        value.status == models::ProposalStatus::Accepted ? audit::kAcceptProposal
                                                         : audit::kOfferProposal,
        value.input.id, value.revision, request, value);
    if (value.status == models::ProposalStatus::Accepted) {
        const auto inquiry = storage::inquiries::AcceptProposal(
            transaction, organization, value.input.inquiry_id, value.input.id, value.revision);
        platform::audit::Record(transaction, organization, identity, audit::kSetAcceptedProposal,
            inquiry.id, inquiry.revision, request, inquiry);
    }

    transaction.Commit();
    return value;
}

}  // namespace sales
