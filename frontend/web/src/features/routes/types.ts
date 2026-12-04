import type {
  TransportLocationKind,
  TransportLocation,
  RouteBooking,
  AirWaybill,
  BillOfLading,
  RouteDocumentEvent,
  RoutePlan,
  ShipmentsShipmentRouteSegment,
  ShipmentsSeaDetails,
  ShipmentsAirDetails,
  RailwayStation,
  InternationalRoadDetails,
  PickupDetails,
  RailDetails,
} from '../../shared/api/bff';
export type {
  TransportLocationKind,
  TransportLocation,
  RouteBooking,
  AirWaybill,
  BillOfLading,
  RouteDocumentEvent,
  RoutePlan,
  RailwayStation,
  InternationalRoadDetails,
  PickupDetails,
  RailDetails,
};
export type SeaDetails = ShipmentsSeaDetails;
export type AirDetails = ShipmentsAirDetails;
export type ShipmentRouteSegment = ShipmentsShipmentRouteSegment;
