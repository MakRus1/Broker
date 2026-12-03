#include <components/event_acceptance.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/v1/events/publish/view.hpp>

namespace notifications::views::api::internal::v1::events::publish {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    deps.event_acceptance->AcceptEvent(request.body, caller.User());
    return Response200{.accepted = true};
}
}  // namespace notifications::views::api::internal::v1::events::publish
