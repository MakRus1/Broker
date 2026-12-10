#pragma once
#include <chrono>
#include <mutex>
#include <string>
#include <userver/clients/http/client.hpp>
#include <userver/components/component_base.hpp>
#include <userver/engine/mutex.hpp>

namespace platform::auth {
// Отдельный клиент OAuth: секреты, формат запроса и транспортная политика не нужны бизнес-коду.
class ServiceTokenProvider final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "service-token-provider";
    ServiceTokenProvider(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    std::string GetAccessToken() const;
    static userver::yaml_config::Schema GetStaticConfigSchema();

  private:
    userver::clients::http::Client& http_;
    std::string endpoint_;
    std::string client_id_;
    std::string client_secret_;
    std::chrono::milliseconds timeout_;
    int retries_;
    // Токен переиспользуется до exp: один запрос на доставку, а не на каждый вызов.
    mutable userver::engine::Mutex mutex_;
    mutable std::string token_;
    mutable std::chrono::steady_clock::time_point expires_{};
};
}  // namespace platform::auth

template <>
inline constexpr bool userver::components::kHasValidate<platform::auth::ServiceTokenProvider> =
    true;
