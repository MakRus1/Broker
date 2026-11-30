#include <audit/actions.hpp>
#include <components/inquiries.hpp>
#include <components/shipment_route.hpp>
#include <converters/shipment_command.hpp>
#include <converters/transport_location.hpp>
#include <domain/inquiry.hpp>
#include <events/shipment_command.hpp>
#include <models/errors.hpp>
#include <platform/document_number.hpp>
#include <platform/http_client.hpp>
#include <platform/outbox/component.hpp>
#include <storage/inquiries.hpp>
#include <storage/settings.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace pg = userver::storages::postgres;

InquiriesComponent::InquiriesComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()),
      counterparties_(context.FindComponent<clients::counterparties::Component>().GetClient()),
      organizations_(context.FindComponent<clients::organizations::Component>().GetClient()),
      transport_locations_(
          context.FindComponent<clients::transport_locations::Component>().GetClient()) {}

models::Inquiry InquiriesComponent::SaveInquiry(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::SaveInquiryRequest& request) const {
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    domain::ValidateSave(
        request, storage::inquiries::LockIfExists(transaction, organization, request.id));
    std::string number;
    if (request.expected_revision == 0) {
        const auto settings = storage::settings::Find(transaction, organization);
        const auto allocation =
            storage::inquiries::NextNumber(transaction, organization, settings.reset_number_yearly);
        number = platform::FormatDocumentNumber(
            settings.inquiry_number_template, allocation.Date, allocation.Sequence);
        if (number.size() > 128)
            throw ApiError<400>{"number_too_long", "Номер запроса длиннее 128 символов"};
    }

    const auto saved = request.expected_revision == 0
        ? storage::inquiries::Create(transaction, organization, request, number)
        : storage::inquiries::Update(transaction, organization, request);
    if (!saved)
        throw ApiError<409>{
            "revision_conflict", "Запись уже существует, изменена или передана в поставку"};
    const auto result = storage::inquiries::Find(transaction, organization, request.id);
    platform::audit::Record(transaction, organization, identity,
        request.expected_revision == 0 ? audit::kCreateInquiry : audit::kUpdateInquiry, result.id,
        result.revision, request, result);
    transaction.Commit();
    return result;
}

models::Inquiry InquiriesComponent::FindInquiry(
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const {
    return storage::inquiries::Find(cluster_, organization, id);
}

models::ShipmentCreationContext InquiriesComponent::PrepareShipmentCreation(
    const boost::uuids::uuid& organization, std::string_view token,
    const models::Inquiry& inquiry) const try {
    const auto party =
        counterparties_.ApiV1CounterpartiesGet({.body = {.id = inquiry.customer_id}}, token)
            .counterparty;
    if (party.archived)
        throw ApiError<409>{"archived_customer", "Клиент находится в архиве"};
    models::ShipmentCreationContext creation{.InquiryRevision = inquiry.revision,
        .Logist = party.logist.value_or(std::nullopt),
        .RouteSegments = inquiry.route_segments};
    if (creation.Logist) {
        const auto employees = organizations_.ApiOrganizationsEmployeesList(
            {.body = {.limit = 1, .organization_id = organization, .subject = creation.Logist}},
            token);
        if (employees.items.empty())
            throw ApiError<400>{
                "invalid_logist", "В карточке клиента назначен недействующий логист"};
    }

    const auto references = route_rules::CollectReferences(creation.RouteSegments);
    models::TransportLocations locations;
    if (!references.LocationIds.empty()) {
        const auto response = transport_locations_.ApiV1RouteLocationsGetBatch(
            {.body = {.ids = {references.LocationIds.begin(), references.LocationIds.end()}}},
            token);
        for (const auto& location : response.items)
            locations.emplace(location.id, converters::ToTransportLocation(location));
    }
    route_rules::ResolveLocations(creation.RouteSegments, locations);
    for (const auto& id : references.CounterpartyIds) {
        const auto counterparty =
            counterparties_.ApiV1CounterpartiesGet({.body = {.id = id}}, token).counterparty;
        if (counterparty.archived)
            throw ApiError<400>{
                "invalid_route_counterparty", "Выберите действующего контрагента участка"};
    }

    return creation;
} catch (const platform::http::ErrorByStatus<403>&) {

    throw ApiError<403>{"reference_forbidden", "Нет доступа к связанным данным"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw ApiError<404>{"reference_not_found", "Связанный объект не найден в организации"};
}

models::Inquiry InquiriesComponent::StartShipmentCreation(const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const models::CreateShipmentRequest& request,
    const models::ShipmentCreationContext& creation) const {

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    const auto inquiry = storage::inquiries::Lock(transaction, organization, request.id);
    if (inquiry.shipment_id.has_value() || inquiry.converting) {
        transaction.Commit();
        return inquiry;
    }
    if (inquiry.revision != request.expected_revision ||
        inquiry.revision != creation.InquiryRevision)
        throw ApiError<409>{"revision_conflict", "Запрос изменён. Обновите карточку"};
    if (inquiry.status != models::InquiryStatus::Agreed || inquiry.conversion_error.has_value())
        throw ApiError<409>{"not_agreed", "Сначала согласуйте запрос"};
    const auto command = converters::ToShipmentCommand(organization, actor, inquiry, creation);

    storage::inquiries::StartConversion(transaction, organization, inquiry.id, command);
    platform::outbox::Enqueue(transaction, kCreateShipment, inquiry.id, command);
    const auto result = storage::inquiries::Find(transaction, organization, inquiry.id);
    transaction.Commit();
    return result;
}

}  // namespace sales
