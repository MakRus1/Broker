#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/stored_contact.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <platform/auth/identity.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL контактов с клиентом.
namespace sales::storage::contacts {
namespace pg = userver::storages::postgres;

// Блокирует контакт и возвращает его вместе с исходным запросом; nullopt — контакта нет.
std::optional<models::StoredContact> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

models::SalesContact Add(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::AddSalesContactRequest& request, const platform::auth::Identity& author);
models::SalesContact Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::UpdateSalesContactRequest& request);

// Контакты карточки от новых к старым, до request.before; на одну строку больше лимита.
std::vector<models::SalesContact> List(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListSalesContactsRequest& request);

}  // namespace sales::storage::contacts
