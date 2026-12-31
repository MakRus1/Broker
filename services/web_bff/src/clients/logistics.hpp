#pragma once
#include <clients/logistics/client.hpp>
#include <platform/http_client.hpp>
#include <userver/logging/log.hpp>
#include <userver/utils/boost_uuid4.hpp>

#include <set>
#include <string>
#include <string_view>
#include <vector>

namespace web_bff::clients::logistics {
namespace detail {
inline std::vector<models::RegistryFilter> IdFilter(const std::set<boost::uuids::uuid>& ids) {
    std::vector<std::string> values;
    for (const auto& id : ids)
        values.push_back(::userver::utils::ToString(id));
    return {{.field = "id", .values = std::move(values)}};
}

// Записи для подписей в строках реестра. Без права чтения или при сбое Logistics
// список пуст: строки останутся без подписей, сбой пишется в лог.
template <typename T, typename Load>
std::vector<T> LoadForLabels(std::string_view entity, Load load) try {
    return load();
} catch (const ::platform::http::CancelledError&) {

    throw;
} catch (const ::platform::http::ErrorByStatus<403>&) {
    return {};
} catch (const ApiV1TransportationsList::Error429&) {
    LOG_WARNING() << entity << " unavailable for registry, HTTP 429";
    return {};
} catch (const ::platform::http::ServerError& error) {
    LOG_WARNING() << entity << " unavailable for registry, HTTP " << error.GetStatus();
    return {};
} catch (const ::platform::http::TransportError& error) {
    LOG_WARNING() << entity << " unavailable for registry: " << error.what();
    return {};
} catch (const ::platform::http::ContractError& error) {
    LOG_WARNING() << entity << " invalid response for registry: " << error.what();
    return {};
}
}  // namespace detail

inline std::vector<models::Shipment> ShipmentsByIds(
    const Client& client, const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    if (ids.empty())
        return {};
    return detail::LoadForLabels<models::Shipment>("shipments", [&] {
        return client
            .ApiV1ShipmentsList({.body = {.filters = detail::IdFilter(ids),
                                     .limit = static_cast<std::int64_t>(ids.size())}},
                access_token)
            .items;
    });
}

inline std::vector<models::Transportation> TransportationsByIds(
    const Client& client, const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    if (ids.empty())
        return {};
    return detail::LoadForLabels<models::Transportation>("transportations", [&] {
        return client
            .ApiV1TransportationsList({.body = {.filters = detail::IdFilter(ids),
                                           .limit = static_cast<std::int64_t>(ids.size())}},
                access_token)
            .items;
    });
}
}  // namespace web_bff::clients::logistics
