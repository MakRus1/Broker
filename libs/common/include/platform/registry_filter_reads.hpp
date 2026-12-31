#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <platform/registry.hpp>
#include <platform/registry_filters.hpp>
#include <string>
#include <tuple>
#include <userver/engine/mutex.hpp>
#include <userver/utils/async.hpp>
#include <userver/utils/fast_scope_guard.hpp>
#include <utility>
#include <vector>

namespace platform::registry {
// Один экземпляр на источник данных. Только активные чтения значений фильтра.
class FilterReads final {
  public:
    using Rows = std::vector<ValueRow>;

    struct Key {
        boost::uuids::uuid Organization;
        std::string Request;
        std::optional<std::string> After;
        std::int64_t Limit;
        const void* Registry{};
        std::string Visibility{};

        bool operator<(const Key& rhs) const {
            if (Registry != rhs.Registry)
                return std::less<const void*>{}(Registry, rhs.Registry);
            return std::tie(Organization, Visibility, After, Limit, Request) <
                std::tie(rhs.Organization, rhs.Visibility, rhs.After, rhs.Limit, rhs.Request);
        }
    };

    // Определение живёт дольше чтений. Сохраняем весь запрос, включая вложенную
    // страницу и направление. Курсор и размер страницы сравниваем отдельно.
    template <typename Definition, typename Request>
    static Key MakeKey(const Definition& registry, const Request& request,
        const boost::uuids::uuid& organization, std::string visibility) {
        namespace json = userver::formats::json;
        json::ValueBuilder value{request};
        value.Remove("after");
        value.Remove("limit");
        return {organization, json::ToStableString(value.ExtractValue()), request.after,
            request.limit, &registry, std::move(visibility)};
    }

    template <typename Definition, typename Request, typename Load, typename Joined>
    Rows ReadValues(const Definition& registry, const Request& request,
        const boost::uuids::uuid& organization, std::string_view visibility, Load load,
        Joined joined) {
        if (visibility.empty() || organization.is_nil())
            return load();
        return Read(MakeKey(registry, request, organization, std::string{visibility}),
            std::move(load), std::move(joined));
    }

    template <typename Load, typename Joined> Rows Read(const Key& key, Load load, Joined joined) {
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
                    userver::utils::SharedAsync("registry-filter-values", std::move(load)));
                current = task;
            }
        }
        joined();
        return task->Get();
    }

    template <typename Load> Rows Read(const Key& key, Load load) {
        return Read(key, std::move(load), [] {});
    }

  private:
    using Task = userver::engine::SharedTaskWithResult<Rows>;

    userver::engine::Mutex mutex_;
    std::map<Key, std::weak_ptr<Task>> active_;
};
}  // namespace platform::registry
