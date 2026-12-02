#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/datetime/date.hpp>

// SQL карточки работы с клиентом. Правил здесь нет, они в domain/card.hpp.
namespace sales::storage::cards {
namespace pg = userver::storages::postgres;

// Блокирует карточку и возвращает её текущий этап; nullopt — карточки нет.
std::optional<boost::uuids::uuid> LockStage(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Карточка; если её нет — 404 not_found.
models::SalesCard Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
models::SalesCard Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Создаёт карточку; false — карточка с таким id уже есть.
bool Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request);
// Обновляет карточку при неизменной редакции; false — редакция другая.
bool Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request);

// Если в запросе меняется следующее действие, забывает контакт, из которого оно взято.
void ClearChangedActionSource(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveSalesCardRequest& request);
// Берёт следующее действие карточки из контакта и запоминает контакт как источник.
void SetNextActionFromContact(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& card_id, const std::string& next_action,
    userver::utils::datetime::Date next_action_date, const boost::uuids::uuid& contact_id);
// Повторяет в карточке исправленное следующее действие контакта, если карточка
// взяла его из этого контакта. nullopt — карточка не изменилась.
std::optional<models::SalesCard> CorrectNextAction(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::UpdateSalesContactRequest& request);

}  // namespace sales::storage::cards
