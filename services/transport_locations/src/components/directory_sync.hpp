#pragma once
#include <boost/uuid/uuid.hpp>
#include <chrono>
#include <cstddef>
#include <functional>
#include <optional>
#include <string>
#include <userver/components/component_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace transport_locations {
struct SyncPolicy {
    bool Enabled;
    int PeriodSeconds;
    std::chrono::milliseconds HttpTimeout;
    int HttpRetries;
    int RetryInitialSeconds;
    int RetryMaxSeconds;
};

struct DirectorySnapshot {
    std::size_t RecordCount;
    std::string Hash;
    std::optional<std::string> Revision;
};

using DirectoryWriter = std::function<void(userver::storages::postgres::Transaction&)>;

// При потере аренды возвращает false без записи. Транзакцией владеет вызывающий компонент.
[[nodiscard]] bool PublishDirectorySnapshot(userver::storages::postgres::Transaction& tx,
    const std::string& source, const boost::uuids::uuid& lease, const SyncPolicy& policy,
    const DirectorySnapshot& snapshot, const DirectoryWriter& publish);

class DirectorySyncComponent final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "directory-sync";
    DirectorySyncComponent(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    void Run(const std::string& source, const SyncPolicy& policy, int requests,
        const std::function<void(const boost::uuids::uuid&)>& sync) const;

  private:
    userver::storages::postgres::ClusterPtr cluster_;
};
}  // namespace transport_locations

template <>
inline constexpr bool
    userver::components::kHasValidate<transport_locations::DirectorySyncComponent> = true;
