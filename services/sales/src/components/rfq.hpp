#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/finance/client.hpp>
#include <clients/organizations/client.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace sales {
class RfqComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "sales-rfq";
    RfqComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::ProposalSuggestionResult SuggestMinimumPurchase(const models::Inquiry& inquiry,
        userver::utils::datetime::Date date, std::string_view token) const;
    models::Rfq FindRfq(const boost::uuids::uuid& organization, const boost::uuids::uuid& id) const;
    std::vector<models::Rfq> ListRfqs(
        const boost::uuids::uuid& organization, const boost::uuids::uuid& inquiry_id) const;
    // Проверяет клиента и ответственного, заполняет снимки поставщиков и меток в input.
    void PrepareRfq(const boost::uuids::uuid& organization, std::string_view access_token,
        const models::Inquiry& inquiry, models::RfqInput& input) const;
    models::Rfq SaveRfq(const boost::uuids::uuid& organization,
        const platform::auth::Identity& identity, const models::SaveRfqRequest& request,
        models::RfqInput input) const;
    // Сохранённая редакция запроса ставок; если её нет — 404 rfq_not_found.
    models::Rfq GetRfqRevision(
        const boost::uuids::uuid& organization, const models::RevisionRequest& request) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
    clients::counterparties::Client counterparties_;
    clients::organizations::Client organizations_;
    clients::finance::Client finance_;
};
}  // namespace sales

template <> inline constexpr bool userver::components::kHasValidate<sales::RfqComponent> = true;
