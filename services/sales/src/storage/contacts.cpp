#include <sales/sql_queries.hpp>
#include <storage/contacts.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
}  // namespace

namespace sales::storage::contacts {
std::optional<models::StoredContact> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kGetContact, organization, id)
        .AsOptionalSingleRow<models::StoredContact>(pg::kRowTag);
}

models::SalesContact Add(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::AddSalesContactRequest& request, const platform::auth::Identity& author) {
    const auto row =
        transaction
            .Execute(sql::kAddContact, organization, json::ValueBuilder(request).ExtractValue(),
                author.Subject, author.Issuer)
            .AsSingleRow<json::Value>();
    return models::ParseModelJson(row, std::type_identity<models::SalesContact>{});
}

models::SalesContact Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::UpdateSalesContactRequest& request) {
    const auto row = transaction
                         .Execute(sql::kUpdateContact, organization, request.id,
                             json::ValueBuilder(request).ExtractValue())
                         .AsSingleRow<json::Value>();
    return models::ParseModelJson(row, std::type_identity<models::SalesContact>{});
}

std::vector<models::SalesContact> List(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListSalesContactsRequest& request) {
    const auto rows = cluster->Execute(pg::ClusterHostType::kMaster, sql::kListContacts,
        organization, request.card_id, request.before, request.limit + 1);
    std::vector<models::SalesContact> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<json::Value>())
        result.push_back(models::ParseModelJson(row, std::type_identity<models::SalesContact>{}));
    return result;
}

}  // namespace sales::storage::contacts
