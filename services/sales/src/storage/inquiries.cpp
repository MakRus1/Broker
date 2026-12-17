#include <platform/handler_error.hpp>
#include <sales/sql_queries.hpp>
#include <storage/inquiries.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/date.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
using platform::ApiError;

std::optional<models::Inquiry> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<json::Value>();
    if (!row.has_value())
        return std::nullopt;
    return models::ParseModelJson(*row, std::type_identity<models::Inquiry>{});
}

models::Inquiry Require(const pg::ResultSet& rows) {
    auto inquiry = Read(rows);
    if (!inquiry.has_value())
        throw platform::ApiError<404>{"not_found", "Входящий запрос не найден"};
    return std::move(*inquiry);
}
}  // namespace

namespace sales::storage::inquiries {
models::Inquiry Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(transaction.Execute(sql::kLockInquiries, organization, id));
}

std::optional<models::Inquiry> LockIfExists(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return Read(transaction.Execute(sql::kLockInquiries, organization, id));
}

models::Inquiry Find(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(transaction.Execute(sql::kGetInquiries, organization, id));
}

models::Inquiry Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetInquiries, organization, id));
}

models::NumberAllocation NextNumber(
    pg::Transaction& transaction, const boost::uuids::uuid& organization, bool reset_yearly) {
    return transaction
        .Execute(sql::kNextDocumentNumber, organization, std::string{"inquiry"}, reset_yearly)
        .AsSingleRow<models::NumberAllocation>(pg::kRowTag);
}

std::optional<models::Inquiry> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::SaveInquiryRequest& request,
    const std::string& number) {
    return Read(transaction.Execute(
        sql::kCreateInquiries, organization, json::ValueBuilder(request).ExtractValue(), number));
}

std::optional<models::Inquiry> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::SaveInquiryRequest& request) {
    return Read(transaction.Execute(sql::kUpdateInquiries, organization,
        json::ValueBuilder(request).ExtractValue(), request.expected_revision));
}

models::Inquiry StartConversion(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id,
    const clients::logistics::models::EnsureShipmentRequest& command) {
    return Require(transaction.Execute(
        sql::kStartConversion, organization, id, json::ValueBuilder(command).ExtractValue()));
}

models::Inquiry AcceptProposal(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const boost::uuids::uuid& proposal_id,
    std::int64_t proposal_revision) {
    return Require(transaction.Execute(
        sql::kAcceptInquiryProposal, organization, id, proposal_id, proposal_revision));
}

std::optional<models::Inquiry> CompleteConversion(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id,
    const boost::uuids::uuid& shipment_id, const std::optional<std::string>& import_error) {
    return Read(
        transaction.Execute(sql::kCompleteConversion, organization, id, shipment_id, import_error));
}

std::optional<models::Inquiry> RejectConversion(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id,
    const std::string& reason) {
    return Read(transaction.Execute(sql::kRejectConversion, organization, id, reason));
}

}  // namespace sales::storage::inquiries
