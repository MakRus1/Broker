#pragma once
#include <type_traits>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <utility>

namespace platform::db {
// Согласованное чтение нескольких запросов без записи.
inline constexpr userver::storages::postgres::TransactionOptions kReadOnlySnapshot{
    userver::storages::postgres::IsolationLevel::kRepeatableRead,
    userver::storages::postgres::TransactionOptions::kReadOnly};

// Чтение нескольких запросов в одном снимке (RepeatableRead, read only): fn(transaction)
// выполняется в транзакции, после неё транзакция фиксируется, результат fn возвращается.
// Исключение из fn откатывает транзакцию.
template <typename Fn>
auto ReadOnly(userver::storages::postgres::Cluster& cluster, Fn&& fn,
    userver::storages::postgres::ClusterHostType host =
        userver::storages::postgres::ClusterHostType::kMaster) {
    auto transaction = cluster.Begin(host, kReadOnlySnapshot);
    using Result = std::invoke_result_t<Fn&, userver::storages::postgres::Transaction&>;
    if constexpr (std::is_void_v<Result>) {
        fn(transaction);
        transaction.Commit();
    } else {
        Result result = fn(transaction);
        transaction.Commit();
        return result;
    }
}

template <typename Fn>
auto ReadOnly(const userver::storages::postgres::ClusterPtr& cluster, Fn&& fn,
    userver::storages::postgres::ClusterHostType host =
        userver::storages::postgres::ClusterHostType::kMaster) {
    return ReadOnly(*cluster, std::forward<Fn>(fn), host);
}
}  // namespace platform::db
