#pragma once
#include <boost/uuid/uuid.hpp>
#include <clients/shipments/client.hpp>
#include <models/number_allocation.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

// SQL входящего запроса. Правил здесь нет, они в domain/inquiry.hpp.
namespace sales::storage::inquiries {
namespace pg = userver::storages::postgres;

// Блокирует входящий запрос; если его нет — 404 not_found.
models::Inquiry Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
// Блокирует входящий запрос; nullopt — запроса ещё нет.
std::optional<models::Inquiry> LockIfExists(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Входящий запрос; если его нет — 404 not_found.
models::Inquiry Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);
models::Inquiry Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Следующий номер входящего запроса в счётчике организации.
models::NumberAllocation NextNumber(
    pg::Transaction& transaction, const boost::uuids::uuid& organization, bool reset_yearly);

// Создаёт запрос с номером; false — запрос с таким id уже есть.
bool Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveInquiryRequest& request, const std::string& number);
// Обновляет запрос при неизменной редакции; false — редакция другая или запрос
// уже передан в поставку.
bool Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveInquiryRequest& request);

// Отмечает начало создания поставки, если оно ещё не начато.
void StartConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const clients::shipments::models::EnsureShipmentRequest& command);

// Запоминает в запросе согласованную редакцию предложения.
void AcceptProposal(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const boost::uuids::uuid& proposal_id,
    std::int64_t proposal_revision);

// Завершает создание поставки успехом или отказом; false — создание уже завершено.
bool CompleteConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const boost::uuids::uuid& shipment_id);
bool RejectConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const std::string& reason);

}  // namespace sales::storage::inquiries
