#include <algorithm>
#include <audit/actions.hpp>
#include <components/proposals.hpp>
#include <components/rfq_rules.hpp>
#include <domain/inquiry.hpp>
#include <map>
#include <models/errors.hpp>
#include <platform/calendar_date.hpp>
#include <platform/http_client.hpp>
#include <set>
#include <storage/inquiries.hpp>
#include <storage/proposals.hpp>
#include <storage/rfqs.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/utils/text_light.hpp>

namespace sales {
namespace pg = userver::storages::postgres;

namespace {
// Редакции RFQ, на которые ссылаются строки предложения.
template <typename Lines> std::set<storage::rfqs::RevisionKey> QuotedRevisions(const Lines& lines) {
    std::set<storage::rfqs::RevisionKey> keys;
    for (const auto& line : lines)
        if (line.quote_source)
            keys.emplace(line.quote_source->rfq_id, line.quote_source->revision);
    return keys;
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
    const auto rfq_revisions =
        storage::rfqs::FindRevisions(cluster_, organization, QuotedRevisions(input.lines));
    std::map<boost::uuids::uuid, clients::finance::models::FinancialLabel> labels;
    std::set<std::pair<boost::uuids::uuid, boost::uuids::uuid>> quoted_services;
    for (auto& line : input.lines) {
        if (line.quote_source) {
            const auto& source = *line.quote_source;
            rfq_rules::ApplyQuote(
                input, inquiry, rfq_revisions.at({source.rfq_id, source.revision}), line);
            if (!quoted_services.emplace(*line.route_segment_id, line.label_id).second)
                throw ApiError<400>{
                    "duplicate_quote_service", "Выберите один вариант услуги на участке маршрута"};
        }
        auto label_position = labels.find(line.label_id);
        if (label_position == labels.end())
            label_position =
                labels
                    .emplace(line.label_id,
                        finance_.ApiV1FinancialLabelsGet({.body = {.id = line.label_id}}, token)
                            .label)
                    .first;

        const auto& label = label_position->second;
        if (label.archived ||
            label.direction == clients::finance::models::FinancialLabelDirection::Expense ||
            (line.purchase &&
                label.direction != clients::finance::models::FinancialLabelDirection::Both))
            throw ApiError<400>{
                "invalid_label", "Выберите действующую метку, подходящую для дохода и расхода"};
        data.LabelNames.emplace(line.label_id, label.name);
        if (line.supplier_id && !data.SupplierNames.contains(*line.supplier_id)) {
            const auto supplier =
                counterparties_.ApiV1CounterpartiesGet({.body = {.id = *line.supplier_id}}, token)
                    .counterparty;
            if (supplier.archived)
                throw ApiError<400>{"archived_supplier", "Поставщик находится в архиве"};
            data.SupplierNames.emplace(*line.supplier_id, supplier.name);
        }
    }

    std::set<std::string> currencies;
    for (const auto& line : input.lines) {
        currencies.insert(line.sale.currency);
        if (line.purchase)
            currencies.insert(line.purchase->currency);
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

    throw ApiError<403>{"reference_forbidden", "Нет доступа к справочникам расчёта"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw ApiError<404>{"reference_not_found", "Связанный объект не найден в организации"};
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
        throw ApiError<409>{"inquiry_changed", "Входящий запрос изменился во время расчёта"};
    for (const auto& line : value.input.lines) {
        if (line.route_segment_id &&
            std::none_of(inquiry.route_segments.begin(), inquiry.route_segments.end(),
                [&](const auto& segment) { return segment.id == *line.route_segment_id; }))
            throw ApiError<400>{"wrong_segment", "Участок не принадлежит запросу"};
    }
    if (expected_revision != 0) {
        const auto previous = storage::proposals::Find(transaction, organization, value.input.id);
        if (previous.status != models::ProposalStatus::Draft)
            throw ApiError<409>{
                "proposal_frozen", "Создайте новый вариант на основе согласованной версии"};
    } else if (storage::proposals::Count(transaction, organization, value.input.inquiry_id) >= 100)
        throw ApiError<409>{"proposal_limit", "В запросе уже 100 вариантов предложения"};
    value.revision = expected_revision + 1;
    if (!storage::proposals::Save(transaction, organization, value, expected_revision))
        throw ApiError<409>{"revision_conflict", "Предложение изменено. Откройте его заново"};
    platform::audit::Record(transaction, organization, identity,
        expected_revision == 0 ? audit::kCreateProposal : audit::kUpdateProposal, value.input.id,
        value.revision, request, value);

    transaction.Commit();
    return value;
}

models::Proposal ProposalsComponent::GetProposalRevision(
    const boost::uuids::uuid& organization, const models::RevisionRequest& request) const {
    return storage::proposals::FindRevision(cluster_, organization, request.id, request.revision);
}

std::vector<models::Proposal> ProposalsComponent::ListProposals(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id) const {
    return storage::proposals::List(cluster_, organization, inquiry_id);
}

models::Proposal ProposalsComponent::ApplyProposalAction(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::ProposalActionRequest& request) const {
    const auto before = storage::proposals::Find(cluster_, organization, request.id);
    // Редакции RFQ неизменяемы: читаем их одним запросом до транзакции.
    const auto quotations =
        storage::rfqs::FindRevisions(cluster_, organization, QuotedRevisions(before.input.lines));

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inquiry =
        storage::inquiries::Lock(transaction, organization, before.input.inquiry_id);
    domain::RequireEditable(inquiry);
    auto value = storage::proposals::Find(transaction, organization, request.id);
    if (value.revision != request.expected_revision || value.revision != before.revision)
        throw ApiError<409>{"revision_conflict", "Предложение изменено"};
    const bool has_cargo_description = inquiry.cargo_description &&
        !userver::utils::text::Trim(*inquiry.cargo_description).empty();
    if (inquiry.revision != value.inquiry_revision)
        throw ApiError<409>{
            "inquiry_changed", "Запрос изменился после расчёта. Создайте копию предложения"};
    const auto today = platform::CurrentUtcDate();
    if (value.input.valid_until && *value.input.valid_until < today)
        throw ApiError<400>{"proposal_expired", "Срок действия предложения истёк. Обновите расчёт"};

    for (const auto& line : value.input.lines) {
        if (!line.quote_source)
            continue;
        const auto& source = *line.quote_source;
        const auto& quotes = quotations.at({source.rfq_id, source.revision}).input.quotes;
        const auto quote = std::find_if(quotes.begin(), quotes.end(),
            [&](const auto& candidate) { return candidate.id == source.quote_id; });
        if (quote == quotes.end())
            throw ApiError<400>{"quote_not_found", "Котировка не найдена"};
        if (quote->valid_until && *quote->valid_until < today)
            throw ApiError<400>{"quote_expired", "Срок действия котировки истёк. Обновите расчёт"};
    }

    if (!has_cargo_description)
        throw ApiError<400>{
            "cargo_required", "Перед предложением клиенту опишите груз во входящем запросе"};
    if (request.action == models::ProposalActionRequest_action::Offer) {
        if (value.status != models::ProposalStatus::Draft)
            throw ApiError<409>{"invalid_status", "Предложение уже зафиксировано"};
        value.status = models::ProposalStatus::Offered;
    } else {
        if (value.status != models::ProposalStatus::Offered)
            throw ApiError<409>{"invalid_status", "Сначала зафиксируйте предложение клиенту"};
        for (const auto& line : value.input.lines)
            if (line.purchase && !line.supplier_id)
                throw ApiError<400>{"supplier_required", "Для переноса закупки укажите поставщика"};
        value.status = models::ProposalStatus::Accepted;
    }
    ++value.revision;
    if (!storage::proposals::Save(transaction, organization, value, request.expected_revision))
        throw ApiError<409>{"revision_conflict", "Предложение изменено. Откройте его заново"};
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
