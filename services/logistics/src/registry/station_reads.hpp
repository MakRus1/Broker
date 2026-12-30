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
        std::shared_ptr<Batch> batch;
        {
            std::lock_guard lock(mutex_);
            const auto current = active_.find(key);
            if (current != active_.end() && !current->second->Task.IsFinished()) {
                batch = current->second;
            } else {
                batch = std::make_shared<Batch>();
                batch->Task = userver::utils::SharedAsync("station-filter-values", std::move(load));
                active_.insert_or_assign(key, batch);
            }
            ++batch->Waiters;
        }

        // Отмена одного ожидания не прерывает остальных. Последний владелец
        // отпускает задачу за пределами блокировки, в том числе при исключении.
        const userver::utils::FastScopeGuard release{[&]() noexcept {
            std::lock_guard lock(mutex_);
            if (--batch->Waiters == 0) {
                const auto current = active_.find(key);
                if (current != active_.end() && current->second == batch)
                    active_.erase(current);
            }
        }};
        return batch->Task.Get();
    }

  private:
    struct Batch {
        userver::engine::SharedTaskWithResult<Rows> Task;
        std::size_t Waiters{};
    };

    userver::engine::Mutex mutex_;
    std::map<Key, std::shared_ptr<Batch>> active_;
};
}  // namespace logistics::transportation_registry
