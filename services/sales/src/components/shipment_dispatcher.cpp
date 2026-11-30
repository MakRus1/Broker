#include <audit/actions.hpp>
#include <components/shipment_dispatcher.hpp>
#include <converters/service_charge_import.hpp>
#include <events/shipment_command.hpp>
#include <models/errors.hpp>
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
    if (!inquiry.accepted_proposal_id)
        return;
    const auto proposal =
        storage::proposals::Find(cluster_, command.organization_id, *inquiry.accepted_proposal_id);
    if (proposal.status != models::ProposalStatus::Accepted ||
        proposal.revision != *inquiry.accepted_proposal_revision)
        throw ApiError<409>{"proposal_changed", "Согласованная версия предложения изменилась"};
    auto batch = converters::ToServiceChargeImport(command, shipment_id, inquiry, proposal);
    finance_.ApiInternalV1ServiceChargesApplyImport({.body = std::move(batch)}, token);
}

ShipmentDispatcher::ShipmentDispatcher(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      finance_(context.FindComponent<clients::finance::Component>().GetClient()),
      shipments_(context.FindComponent<clients::shipments::Component>().GetClient()),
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
        const auto result = shipments_.ApiInternalV1ShipmentsEnsureCreated(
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

    // Остальные ошибки обрабатывает outbox: команда остаётся доступной для повтора.
    TransferProposal(command, shipment_id, tokens_.GetAccessToken());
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
              transaction, organization, id, result.ShipmentId.value())
        : storage::inquiries::RejectConversion(
              transaction, organization, id, result.Rejection.value());
    if (!changed)
        return;

    const auto inquiry = storage::inquiries::Find(transaction, organization, id);

    if (result.Rejection.has_value()) {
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
