#include <components/preferences.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/preferences/list/view.hpp>

namespace user_preferences::views::api::v1::preferences::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto& access_token = caller.AccessToken();

    return Response200{
        .preferences = deps.preferences->ListPreferences(request.body, identity, access_token)};
}
}  // namespace user_preferences::views::api::v1::preferences::list
