#pragma once
#include <chrono>
#include <models/railway_stations.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <set>
#include <string>
#include <userver/formats/json/value.hpp>
#include <vector>

// Исполнение участка маршрута поставки перевозкой. Участок (тип, план, море и авиа)
// принадлежит поставке; перевозка хранит по нему только свои данные: исполнителя,
// факты выезда и прибытия, дату морской выгрузки, детали ЖД, международного авто и вывоза.
namespace logistics::domain::route_execution {
enum class ActualChange { Record, Correction };

// Участок перевозки: участок поставки и исполнение, если оно есть.
models::RouteSegment FromStored(const models::ShipmentRouteSegment& segment,
    const std::optional<userver::formats::json::Value>& execution);

// Хранимое исполнение: данные перевозки без полей участка поставки. nullopt — данных нет,
// строка исполнения не нужна.
std::optional<userver::formats::json::Value> ToStored(const models::RouteSegment&);

// Участок маршрута перевозки по ID.
const models::RouteSegment& FindSegment(
    const models::Transportation&, const boost::uuids::uuid& segment_id);

// Заменяет данные перевозки по участку данными команды. Факты выезда и прибытия
// меняются только командами фактов и сохраняются.
models::RouteSegment ApplySave(models::RouteSegment, const models::SaveRouteSegmentRequest&);

// Записывает или исправляет факт выезда или прибытия.
models::RouteSegment ApplyActual(models::RouteSegment, models::EventKind,
    std::chrono::system_clock::time_point occurred_at, ActualChange);

// Детали соответствуют типу участка, даты корректны и идут по порядку.
void Validate(const models::RouteSegment&);

// Контрагенты из данных перевозки по участку: исполнитель и терминалы авто.
std::set<boost::uuids::uuid> Counterparties(const models::RouteSegment&);

std::vector<boost::uuids::uuid> RailwayStationIds(const models::RouteSegment&);

// Заменяет станции каноническими значениями справочника. Станция, которой уже нет
// в справочнике, допустима, только если участок хранил её раньше.
void ResolveRailwayStations(
    models::RouteSegment&, const models::RouteSegment& previous, const models::RailwayStations&);
}  // namespace logistics::domain::route_execution
