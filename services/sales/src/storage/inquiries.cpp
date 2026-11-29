#include <models/errors.hpp>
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
using sales::ApiError;

std::optional<models::Inquiry> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<json::Value>();
    if (!row.has_value())
        return std::nullopt;
    return models::ParseModelJson(*row, std::type_identity<models::Inquiry>{});
}

models::Inquiry Require(const pg::ResultSet& rows) {
    auto inquiry = Read(rows);
    if (!inquiry.has_value())
        throw ApiError<404>{"not_found", "Входящий запрос не найден"};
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

bool Create(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveInquiryRequest& request, const std::string& number) {
    return !transaction
                .Execute(sql::kCreateInquiries, organization,
                    json::ValueBuilder(request).ExtractValue(), number)
                .IsEmpty();
}

bool Update(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::SaveInquiryRequest& request) {
    return !transaction
                .Execute(sql::kUpdateInquiries, organization,
                    json::ValueBuilder(request).ExtractValue(), request.expected_revision)
                .IsEmpty();
}

void StartConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id,
    const clients::shipments::models::EnsureShipmentRequest& command) {
    transaction.Execute(
        sql::kStartConversion, organization, id, json::ValueBuilder(command).ExtractValue());
}

void AcceptProposal(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const boost::uuids::uuid& proposal_id,
    std::int64_t proposal_revision) {
    transaction.Execute(
        sql::kAcceptInquiryProposal, organization, id, proposal_id, proposal_revision);
}

bool CompleteConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const boost::uuids::uuid& shipment_id) {
    return !transaction.Execute(sql::kCompleteConversion, organization, id, shipment_id).IsEmpty();
}

bool RejectConversion(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, const std::string& reason) {
    return !transaction.Execute(sql::kRejectConversion, organization, id, reason).IsEmpty();
}

}  // namespace sales::storage::inquiries
