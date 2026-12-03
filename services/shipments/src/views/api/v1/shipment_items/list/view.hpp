#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipment_items/list/requests.hpp>
#include <views/api/v1/shipment_items/list/responses.hpp>

namespace shipments::views::api::v1::shipment_items::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::v1::shipment_items::list
