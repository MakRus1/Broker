#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <platform/registry_filters.hpp>
#include <string>
#include <tuple>
#include <userver/engine/mutex.hpp>
#include <userver/testsuite/testpoint.hpp>
#include <userver/utils/async.hpp>
#include <userver/utils/fast_scope_guard.hpp>
#include <utility>
#include <vector>

namespace logistics::transportation_registry {
// Только текущие чтения в одном экземпляре Logistics. Каждая ручка проверяет
// право transportations.read и параметры запроса до присоединения.
class StationReads final {
  public:
    using Key =
        std::tuple<boost::uuids::uuid, std::string, std::optional<std::string>, std::int64_t>;
    using Rows = std::vector<platform::registry::ValueRow>;

    template <typename Load> Rows Read(const Key& key, Load load) {
        std::shared_ptr<Task> task;
        const userver::utils::FastScopeGuard release{[&]() noexcept {
            // Последний владелец может ждать отмены SQL. Освобождаем его до блокировки.
            task.reset();
            std::lock_guard lock(mutex_);
            const auto it = active_.find(key);
            if (it != active_.end() && it->second.expired())
                active_.erase(it);
        }};
        {
            std::lock_guard lock(mutex_);
            auto& current = active_[key];
            task = current.lock();
            if (!task || task->IsFinished()) {
                task = std::make_shared<Task>(
                    userver::utils::SharedAsync("station-filter-values", std::move(load)));
                current = task;
            }
        }
        TESTPOINT("station-page-reader", {});
        return task->Get();
    }

  private:
    using Task = userver::engine::SharedTaskWithResult<Rows>;

    userver::engine::Mutex mutex_;
    std::map<Key, std::weak_ptr<Task>> active_;
};
}  // namespace logistics::transportation_registry
