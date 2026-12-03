#pragma once
#include <converters/json.hpp>
#include <models/pg/idempotent_result.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <platform/audit/audit.hpp>
#include <platform/handler_error.hpp>
#include <shipments/sql_queries.hpp>
#include <string>
#include <type_traits>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>

// Повторы идемпотентных запросов: ключ, запрос и сохранённый результат.
namespace shipments::storage::idempotency {
namespace pg = userver::storages::postgres;
using converters::Document;

template <typename Result, typename Request>
std::optional<Result> ReadReplay(const pg::ResultSet& rows, const Request& request) {
    if (rows.IsEmpty())
        return std::nullopt;
    const auto saved = rows.template AsSingleRow<models::pg::IdempotentResult>();
    const auto document = Document(request);
    // Ранее сохранённый запрос может содержать UUID в верхнем регистре.
    if (saved.Request != document &&
        Document(models::ParseModelJson(saved.Request, std::type_identity<Request>{})) != document)
        throw platform::ApiError<409>{
            "idempotency_conflict", "Ключ уже использован с другим запросом"};
    return models::ParseModelJson(saved.Result, std::type_identity<Result>{});
}

// Ключ повтора живёт в пределах действия журнала: тип результата берётся из действия,
// поэтому строковых имён действий и ручного указания типа в вызовах нет.

// Занимает ключ одной вставкой. Если ключ уже занят, возвращает сохранённый результат:
// вставка того же ключа из параллельной транзакции дожидается её фиксации.
// Занятый ключ транзакция обязана закрыть через SaveReplay до фиксации.
template <typename Result, typename Request>
std::optional<Result> ClaimReplay(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, platform::audit::Action<Result> action,
    const Request& request) {
    const std::string name{action.Name};
    if (!transaction
             .Execute(sql::kClaimIdempotency, organization, name, request.idempotency_key,
                 Document(request))
             .IsEmpty())
        return std::nullopt;
    const auto rows =
        transaction.Execute(sql::kFindIdempotency, organization, name, request.idempotency_key);
    return ReadReplay<Result>(rows, request);
}

// Быстрый повтор не зависит от доступности внешних справочников. Запись и гонки
// по-прежнему защищены ClaimReplay внутри транзакции создания.
template <typename Result, typename Request>
std::optional<Result> FindSavedReplay(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, platform::audit::Action<Result> action,
    const Request& request) {
    const auto rows = cluster->Execute(pg::ClusterHostType::kMaster, sql::kFindIdempotency,
        organization, std::string{action.Name}, request.idempotency_key);
    return ReadReplay<Result>(rows, request);
}

template <typename Request, typename Result>
void SaveReplay(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    platform::audit::Action<Result> action, const Request& request,
    const std::type_identity_t<Result>& result) {
    transaction.Execute(sql::kSaveIdempotency, organization, std::string{action.Name},
        request.idempotency_key, Document(result));
}
}  // namespace shipments::storage::idempotency
