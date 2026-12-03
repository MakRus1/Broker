#include <components/preferences.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/preferences/save/view.hpp>

namespace user_preferences::views::api::v1::preferences::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto& access_token = caller.AccessToken();

    return Response200{
        .preference = deps.preferences->SavePreference(request.body, identity, access_token)};
}
}  // namespace user_preferences::views::api::v1::preferences::save
