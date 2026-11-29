#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/inquiries.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace sales::storage::inquiries {

models::Inquiry Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    const auto row = transaction.Execute(sql::kLockInquiries, organization, id)
                         .AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        throw ApiError<404>{"not_found", "Входящий запрос не найден"};
    return models::ParseModelJson(*row, std::type_identity<models::Inquiry>{});
}

}  // namespace sales::storage::inquiries
