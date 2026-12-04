#pragma once
#include <userver/storages/postgres/io/composite_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>

namespace logistics::models::pg {
struct IdempotentResult {
    userver::formats::json::Value Request{};
    userver::formats::json::Value Result{};
};
}  // namespace logistics::models::pg

namespace userver::storages::postgres::io {

template <> struct CppToUserPg<::logistics::models::pg::IdempotentResult> {
    static constexpr DBTypeName postgres_name = "public.idempotent_result_v1";
};

}  // namespace userver::storages::postgres::io
