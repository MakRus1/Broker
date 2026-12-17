#include <components/shipment_dispatcher.hpp>
#include <converters/service_charge_import.hpp>
#include <domain/audit.hpp>
#include <events/shipment_command.hpp>
#include <platform/handler_error.hpp>
#include <platform/outbox/component.hpp>
#include <storage/inquiries.hpp>
#include <storage/proposals.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/yaml_config/merge_schemas.hpp>

namespace sales {
namespace pg = userver::storages::postgres;

void ShipmentDispatcher::TransferProposal(const ShipmentCommand& command,
    const boost::uuids::uuid& shipment_id, const std::string& token) const {
    const auto inquiry =
        storage::inquiries::Find(cluster_, command.organization_id, command.source.id);
    if (!inquiry.accepted_proposal_id.has_value())
        return;
    const auto proposal = storage::proposals::Find(
        cluster_, command.organization_id, inquiry.accepted_proposal_id.value());
    if (proposal.status != models::ProposalStatus::Accepted ||
        !inquiry.accepted_proposal_revision.has_value() ||
        proposal.revision != inquiry.accepted_proposal_revision.value())
        throw platform::ApiError<409>{
            "proposal_changed", "Согласованная версия предложения изменилась"};
    auto batch = converters::ToServiceChargeImport(command, shipment_id, inquiry, proposal);
    finance_.ApiInternalV1ServiceChargesApplyImport({.body = std::move(batch)}, token);
}

ShipmentDispatcher::ShipmentDispatcher(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      finance_(context.FindComponent<clients::finance::Component>().GetClient()),
      logistics_(context.FindComponent<clients::logistics::Component>().GetClient()),
      notifications_(context.FindComponent<clients::notifications::Component>().GetClient()),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()),
      tokens_(context.FindComponent<platform::auth::ServiceTokenProvider>()) {
    context.FindComponent<platform::outbox::Component>().RegisterHandler(
        kCreateShipment,
        [this](const ShipmentCommand& command) -> models::ShipmentDelivery {
            return DeliverShipmentCreation(command);
        },
        [this](pg::Transaction& transaction, const ShipmentCommand& command,
            const models::ShipmentDelivery& result) {
            CompleteShipmentCreation(transaction, command, result);
        });
    context.FindComponent<platform::outbox::Component>().RegisterHandler(
        kPublishNotification, [this](const clients::notifications::models::PublishedEvent& event) {
            namespace api = clients::notifications::ApiInternalV1EventsPublish;
            notifications_.ApiInternalV1EventsPublish(
                {.body =
                        api::ParseBody(userver::formats::json::ValueBuilder(event).ExtractValue())},
                tokens_.GetAccessToken());
        });
}

models::ShipmentDelivery ShipmentDispatcher::DeliverShipmentCreation(
    const ShipmentCommand& command) const {
    boost::uuids::uuid shipment_id;
    try {
        const auto result = logistics_.ApiInternalV1ShipmentsEnsureCreated(
            {.body = {.actor_issuer = command.actor_issuer,
                 .actor_subject = command.actor_subject,
                 .organization_id = command.organization_id,
                 .shipment = command.shipment,
                 .source = command.source}},
            tokens_.GetAccessToken());
        shipment_id = result.shipment.id;
    } catch (const platform::http::ErrorByStatus<400>& error) {
        return {.ShipmentId = std::nullopt, .Rejection = std::string{error.what()}.substr(0, 2000)};
    }

    // Поставка уже создана. При отказе Finance сохраняем связь с ней и причину отказа.
    // Сбои сети, временные ошибки и проблемы доступа повторяет outbox.
    const auto token = tokens_.GetAccessToken();
    try {
        TransferProposal(command, shipment_id, token);
    } catch (const platform::http::ApiError& error) {
        const auto status = error.GetStatus();
        if (status != 400 && status != 404 && status != 409)
            throw;
        return {.ShipmentId = shipment_id, .Rejection = "Finance HTTP " + std::to_string(status)};
    }
    return {.ShipmentId = shipment_id, .Rejection = std::nullopt};
}

void ShipmentDispatcher::CompleteShipmentCreation(pg::Transaction& transaction,
    const ShipmentCommand& command, const models::ShipmentDelivery& result) const {
    const auto organization = command.organization_id;
    const auto id = command.source.id;
    platform::auth::Identity actor;
    actor.Issuer = command.actor_issuer;
    actor.Subject = command.actor_subject;
    storage::inquiries::LockIfExists(transaction, organization, id);

    const auto changed = result.ShipmentId.has_value()
        ? storage::inquiries::CompleteConversion(
              transaction, organization, id, result.ShipmentId.value(), result.Rejection)
        : storage::inquiries::RejectConversion(
              transaction, organization, id, result.Rejection.value());
    if (!changed.has_value())
        return;
    const auto& inquiry = changed.value();

    if (!result.ShipmentId.has_value()) {
        namespace notification = clients::notifications::models;
        const auto event_id = "inquiry-shipment-failed:" + userver::utils::ToString(id) + ":" +
            std::to_string(inquiry.revision);
        const notification::PublishedEvent event{
            .value = notification::InquiryShipmentCreationFailed{.id = event_id,
                .organization_id = organization,
                .payload = {.inquiry_id = inquiry.id,
                    .inquiry_number = inquiry.number,
                    .recipient_issuer = command.actor_issuer,
                    .recipient_subject = inquiry.manager_subject,
                    .revision = inquiry.revision}}};
        platform::outbox::Enqueue(transaction, kPublishNotification, event_id, event);
    }

    platform::audit::Record(transaction, organization, actor,
        result.ShipmentId.has_value() ? audit::kCompleteConversion : audit::kRejectConversion,
        inquiry.id, inquiry.revision, command, inquiry);
}

userver::yaml_config::Schema ShipmentDispatcher::GetStaticConfigSchema() {
    return userver::yaml_config::MergeSchemas<userver::components::ComponentBase>(R"(
type: object
description: Создание поставок из согласованных запросов
additionalProperties: false
properties: {}
)");
}
}  // namespace sales
