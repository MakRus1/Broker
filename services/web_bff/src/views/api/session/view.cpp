#include <platform/browser/session.hpp>
#include <views/api/session/view.hpp>

namespace web_bff::views::api::session {
Response View::Handle(Request&&, const platform::browser::BrowserSession& session, Deps deps) {
    // Для сессии нужны все права пользователя в его единственной доступной организации.
    const auto access = deps.organizations.ApiOrganizationsAccess({}, session.Access);
    const auto profile = deps.organizations.ApiOrganizationsProfile({}, session.Access);
    return Response200{.actor = session.User.ActorId(),
        .csrf_token = session.Csrf,
        .display_name = profile.display_name.value_or(session.User.DisplayName),
        .organization_id = access.organization_id,
        .permissions = access.permissions,
        .subject = session.User.Subject};
}
}  // namespace web_bff::views::api::session
