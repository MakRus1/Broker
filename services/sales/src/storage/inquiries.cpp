#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/inquiries.hpp>
#include <storage/json_row.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace sales::storage::inquiries {

models::Inquiry Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    auto inquiry = OptionalJsonRow<models::Inquiry>(
        transaction.Execute(sql::kLockInquiries, organization, id));
    if (!inquiry.has_value())
        throw ApiError<404>{"not_found", "Входящий запрос не найден"};
    return std::move(*inquiry);
}

}  // namespace sales::storage::inquiries
