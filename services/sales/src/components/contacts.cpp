#include <audit/actions.hpp>
#include <components/contacts.hpp>
#include <domain/contact.hpp>
#include <platform/handler_error.hpp>
#include <storage/cards.hpp>
#include <storage/contacts.hpp>
#include <userver/components/component_context.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/component.hpp>

namespace sales {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;

ContactsComponent::ContactsComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(
          context.FindComponent<userver::components::Postgres>("postgres-sales").GetCluster()) {}

models::ContactAddition ContactsComponent::AddContact(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity, const models::AddSalesContactRequest& request) const {
    const auto& body = request;
    domain::ValidateContact(body.result, body.next_action, body.next_action_date);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    if (!storage::cards::LockStage(transaction, organization, body.card_id).has_value())
        throw platform::ApiError<404>{"not_found", "Карточка клиента не найдена в организации"};

    const auto previous = storage::contacts::Lock(transaction, organization, body.id);
    auto card = storage::cards::Find(transaction, organization, body.card_id);
    if (previous.has_value()) {
        // Повтор того же запроса возвращает сохранённый контакт.
        const auto document = json::ValueBuilder(body).ExtractValue();
        if (previous->Request != document &&
            json::ValueBuilder(models::ParseModelJson(previous->Request,
                                   std::type_identity<models::AddSalesContactRequest>{}))
                    .ExtractValue() != document)
            throw platform::ApiError<409>{
                "contact_conflict", "Запись контакта уже сохранена с другими данными"};
        auto contact =
            models::ParseModelJson(previous->Contact, std::type_identity<models::SalesContact>{});
        transaction.Commit();
        return models::ContactAddition{.card = card, .item = contact};
    }
    if (card.revision != body.expected_revision)
        throw platform::ApiError<409>{
            "revision_conflict", "Карточка клиента изменена. Откройте её заново"};
    const auto contact = storage::contacts::Add(transaction, organization, body, identity);
    platform::audit::Record(transaction, organization, identity, audit::kAddContact, contact.id,
        contact.revision, body, contact);
    if (body.next_action.has_value()) {
        storage::cards::SetNextActionFromContact(transaction, organization, body.card_id,
            body.next_action.value(), body.next_action_date.value(), contact.id);
        card = storage::cards::Find(transaction, organization, body.card_id);
        platform::audit::Record(transaction, organization, identity, audit::kSetNextAction, card.id,
            card.revision, body, card);
    }

    transaction.Commit();
    return models::ContactAddition{.card = card, .item = contact};
}

models::ContactsPage ContactsComponent::ListContacts(
    const boost::uuids::uuid& organization, const models::ListSalesContactsRequest& request) const {
    storage::cards::Find(cluster_, organization, request.card_id);
    auto rows = storage::contacts::List(cluster_, organization, request);
    models::ContactsPage response;
    for (auto& contact : rows) {
        if (response.items.size() == static_cast<std::size_t>(request.limit)) {
            response.next_before = response.items.back().id;
            break;
        }
        response.items.push_back(std::move(contact));
    }

    return response;
}

models::SalesContact ContactsComponent::UpdateContact(const boost::uuids::uuid& organization,
    const platform::auth::Identity& identity,
    const models::UpdateSalesContactRequest& request) const {
    const auto& body = request;
    domain::ValidateContact(body.result, body.next_action, body.next_action_date);

    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    storage::cards::LockStage(transaction, organization, body.card_id);
    const auto stored = storage::contacts::Lock(transaction, organization, body.id);
    if (!stored.has_value())
        throw platform::ApiError<404>{"not_found", "Контакт не найден в организации"};

    const auto current =
        models::ParseModelJson(stored->Contact, std::type_identity<models::SalesContact>{});
    if (current.card_id != body.card_id)
        throw platform::ApiError<404>{"not_found", "Контакт не найден в карточке"};
    if (current.revision != body.expected_revision)
        throw platform::ApiError<409>{
            "revision_conflict", "Контакт изменён. Откройте запись заново"};
    const auto contact = storage::contacts::Update(transaction, organization, body);
    platform::audit::Record(transaction, organization, identity, audit::kUpdateContact, contact.id,
        contact.revision, body, contact);
    const auto card = storage::cards::CorrectNextAction(transaction, organization, body);
    if (card.has_value())
        platform::audit::Record(transaction, organization, identity, audit::kSetNextAction,
            card->id, card->revision, body, *card);

    transaction.Commit();
    return contact;
}

}  // namespace sales
