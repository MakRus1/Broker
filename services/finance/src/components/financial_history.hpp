#pragma once
#include <openapi/models.hpp>
#include <storage/history.hpp>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace finance {
class FinancialHistoryComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "finance-history";
    FinancialHistoryComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    models::FinancialHistoryResponse GetHistory(const boost::uuids::uuid& organization,
        const models::HistoryRequest& body, storage::history::Source source,
        bool include_related) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace finance

template <>
inline constexpr bool userver::components::kHasValidate<finance::FinancialHistoryComponent> = true;
