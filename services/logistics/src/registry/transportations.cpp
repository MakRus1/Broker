#include <converters/transportation_registry.hpp>
#include <converters/transportations.hpp>
#include <models/errors.hpp>
#include <models/transportation_registry_row.hpp>
#include <platform/db.hpp>
#include <platform/registry_read.hpp>
#include <registry/station_reads.hpp>
#include <registry/transportation_query.hpp>
#include <registry/transportations.hpp>
#include <userver/testsuite/testpoint.hpp>

namespace logistics::transportation_registry {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

models::TransportationListResult List(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ListTransportationsRequest& request) {
    // Все данные карточек страницы читаются одним запросом.
    const auto page = platform::registry::ReadPage<models::TransportationRegistryRow>(cluster,
        transportation_registry_query::kRegistry, request, organization,
        [](const auto& row) { return row.Transportation.Id; });
    return models::TransportationListResult{
        .items = converters::Convert(converters::Convert(page.Rows)),
        .next_cursor = page.NextCursor};
}

models::RegistryFilterValues FilterValues(const pg::ClusterPtr& cluster,
    StationReads& station_reads, const boost::uuids::uuid& organization,
    const models::FilterValuesRequest& request) {
    try {
        const bool route = request.scope == models::FilterValuesScope::Route;
        models::RegistryFilterValues result;
        result.fields = registry::DescribeFields<models::RegistryField>(route
                ? std::span<const registry::RegistryField>{transportation_registry_query::
                          route_registry::kFields}
                : std::span<const registry::RegistryField>{
                      transportation_registry_query::registry_fields::kFields});
        if (!request.field.has_value())
            return result;
        if (route && request.candidates.has_value())
            throw registry::FilterError{"Для участка используйте поиск значений, а не candidates"};
        if (route &&
            request.group > static_cast<int>(request.registry.route_filters.has_value()
                                    ? request.registry.route_filters.value().size()
                                    : 0))
            throw registry::FilterError{"Некорректный номер группы участка"};
        if (!route && request.group != 0)
            throw registry::FilterError{"Номер группы допустим только для участка"};

        auto query = route ? transportation_registry_query::route_registry::BuildValues(
                                 request.registry, organization, request.field.value(),
                                 request.group, request.query, request.after, request.limit,
                                 [&](auto& builder) {
                                     registry::ApplyFilters(builder,
                                         transportation_registry_query::registry_fields::kFields,
                                         request.registry.filters);
                                 })
                           : platform::registry::BuildFilterValues(
                                 transportation_registry_query::kRegistry, request, organization);
        auto load = [cluster, query = std::move(query)] {
            // Custom plan сохраняет селективность условий и вариантов связанной коллекции.
            auto transaction =
                cluster->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
            auto rows = registry::ExecuteWithCustomPlan(transaction, query)
                            .AsContainer<StationReads::Rows>(pg::kRowTag);
            transaction.Commit();
            return rows;
        };
        const bool shared = route &&
            transportation_registry_query::route_registry::OnlyStations(
                request.registry, request.field.value()) &&
            !registry::SearchPattern(request.query).has_value();
        // После проверки прав видимость станций ограничена только организацией.
        const auto rows = shared
            ? station_reads.ReadValues(transportation_registry_query::kRegistry, request,
                  organization, "organization", std::move(load),
                  [] { TESTPOINT("station-page-reader", {}); })
            : load();

        platform::registry::FillFilterValues(result, rows, request.limit);
        return result;
    } catch (const registry::FilterError& error) {
        throw platform::ApiError<400>{"invalid_filter", error.what()};
    }
}

}  // namespace logistics::transportation_registry
