#include <components/permission_catalog.hpp>
#include <views/api/internal/permissions/catalog/sync/view.hpp>

namespace organizations::views::api::internal::permissions::catalog::sync {
Response View::Handle(Request&& request, const ::platform::auth::Caller&, Deps deps) {
    auto result = deps.permission_catalog->Sync(request.body);
    return Response200{
        .incomplete_roles = std::move(result.incomplete_roles), .success = result.success};
}
}  // namespace organizations::views::api::internal::permissions::catalog::sync
