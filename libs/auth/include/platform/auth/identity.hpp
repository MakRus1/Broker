#pragma once
#include <boost/uuid/uuid.hpp>
#include <optional>
#include <set>
#include <stdexcept>
#include <string>
#include <string_view>
#include <userver/server/handlers/exceptions.hpp>
#include <userver/server/request/request_context.hpp>

namespace platform::auth {
class Forbidden final : public userver::server::handlers::ExceptionWithCode<
                            userver::server::handlers::HandlerErrorCode::kForbidden> {
  public:
    Forbidden()
        : ExceptionWithCode(userver::server::handlers::InternalMessage{"Permission denied"}) {}
};

struct Identity {
    std::string Issuer;
    std::string Subject;
    std::set<std::string> Permissions;
    std::string DisplayName;
    std::optional<boost::uuids::uuid> Organization;
    std::string ClientId;
    std::string Login;

    std::string ActorId() const {
        return Issuer + "#" + Subject;
    }
};

inline const boost::uuids::uuid& GetOrganization(const Identity& identity) {
    if (!identity.Organization.has_value())
        throw Forbidden{};
    return identity.Organization.value();
}

inline const Identity& GetIdentity(const userver::server::request::RequestContext& context) {
    const auto* identity = context.GetDataOptional<Identity>("platform-auth");
    if (!identity)
        throw userver::server::handlers::Unauthorized{};
    return *identity;
}

inline const std::string& GetAccessToken(const userver::server::request::RequestContext& context) {
    GetIdentity(context);
    return context.GetData<std::string>("platform-auth-access-token");
}

inline bool HasPermission(
    const userver::server::request::RequestContext& context, std::string_view permission) {
    return GetIdentity(context).Permissions.contains(std::string(permission));
}

// Вызывающий Bearer-ручки: пользователь или сервисный клиент, его организация и права.
// Генерируемый обработчик создаёт его после проверки токена и передаёт во view.
class Caller {
  public:
    explicit Caller(const userver::server::request::RequestContext& context)
        : context_(context), identity_(GetIdentity(context)) {}

    const Identity& User() const {
        return identity_;
    }

    // Организация из токена; без неё — 403.
    const boost::uuids::uuid& Organization() const {
        return GetOrganization(identity_);
    }

    bool HasPermission(std::string_view permission) const {
        return identity_.Permissions.contains(std::string(permission));
    }

    // Токен для вызова соседних сервисов от имени пользователя.
    const std::string& AccessToken() const {
        return GetAccessToken(context_);
    }

  private:
    const userver::server::request::RequestContext& context_;
    const Identity& identity_;
};
}  // namespace platform::auth
