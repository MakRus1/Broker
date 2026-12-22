import type { Transportation, Counterparty } from '../../shared/api/bff';
import { RouteStageTitle } from './RouteStageTitle';
import { TransportationRouteHeading } from './TransportationRouteHeading';
import { RoutePlanView } from './RoutePlan';
import { registryValueLabel } from '../registry/registryLabels';
import { useLocalization } from '../localization/Localization';
import { IsoDateInput } from '../../shared/dates/DateInput';
import { businessDate } from '../../shared/dates/calendar';
import { RoadFields } from './RoadFields';
import { SharedRouteDetailsView, sharedRouteDirection } from './SharedRouteDetails';
import { routeDirection, type PlannedRouteSegment } from '../transportations/transportation';
import { RailFields } from './RailFields';
import { useRouteCollapse } from './routeCollapse';
import { modes } from './logisticsLabels';
import type { Session } from '../../shared/api/session';
import { CustomerSelect } from '../counterparties/CustomerSelect';

export function RouteEditorFields({
  initial,
  session,
  customers,
  segments,
  onChange,
  disabled = false,
}: {
  initial: Pick<Transportation, 'shipment_id' | 'route_segments'>;
  session: Session;
  customers: Counterparty[];
  segments: PlannedRouteSegment[];
  onChange: (value: PlannedRouteSegment[]) => void;
  disabled?: boolean;
}) {
  const { translate, locale } = useLocalization();
  const collapse = useRouteCollapse(segments.map((stage) => stage.id));
  const initialSegmentsById = new Map<PlannedRouteSegment['id'], PlannedRouteSegment>();
  for (const stage of initial.route_segments) {
    const { id } = stage;
    if (!initialSegmentsById.has(id)) initialSegmentsById.set(id, stage);
  }
  const customersById = new Map<Counterparty['id'], Counterparty>();
  for (const customer of customers) {
    const { id } = customer;
    if (!customersById.has(id)) customersById.set(id, customer);
  }
  const update = (index: number, value: PlannedRouteSegment) =>
    onChange(segments.map((stage, i) => (i === index ? value : stage)));
  return (
    <div className="route-editor">
      <TransportationRouteHeading
        railHint={segments.some(({ mode }) => mode === 'rail' || mode === 'international_rail')}
        shipmentId={
          segments.some(({ mode }) => mode === 'sea' || mode === 'air')
            ? initial.shipment_id
            : undefined
        }
        onExpand={collapse.expandAll}
        onCollapse={collapse.collapseAll}
      />
      <fieldset disabled={disabled}>
        {segments.map((route_segment, index) => {
          const sharedStage = initialSegmentsById.get(route_segment.id) ?? route_segment;
          const carrier =
            route_segment.contractor_id == null
              ? undefined
              : customersById.get(route_segment.contractor_id);
          return route_segment.mode === 'sea' || route_segment.mode === 'air' ? (
            <details
              className="route-segment"
              key={route_segment.id}
              open={!collapse.collapsed.has(route_segment.id)}
              onToggle={(event) => collapse.toggle(route_segment.id, !event.currentTarget.open)}
            >
              <summary className="route-stage-summary">
                <RouteStageTitle
                  type={route_segment.mode}
                  title={
                    registryValueLabel('mode', route_segment.mode, locale) ??
                    modes[route_segment.mode]
                  }
                  index={index}
                />
                <span className="route-summary-meta">
                  {sharedRouteDirection(sharedStage, locale)}
                </span>
              </summary>
              {route_segment.mode === 'sea' && (
                <div className="route-fields">
                  <label>
                    {translate('transport.seaUnloadingDate')}
                    <IsoDateInput
                      value={route_segment.sea_unloading_date ?? undefined}
                      max={businessDate()}
                      onChange={(date) =>
                        update(index, { ...route_segment, sea_unloading_date: date })
                      }
                    />
                  </label>
                </div>
              )}
              <div className="shared-route-inherited">
                <SharedRouteDetailsView
                  mode={route_segment.mode}
                  sea={sharedStage.sea}
                  air={sharedStage.air}
                  customers={customers}
                  session={session}
                />
              </div>
            </details>
          ) : (
            <details
              className="route-segment"
              key={route_segment.id}
              open={!collapse.collapsed.has(route_segment.id)}
              onToggle={(event) => collapse.toggle(route_segment.id, !event.currentTarget.open)}
            >
              <summary className="route-stage-summary">
                <RouteStageTitle
                  type={route_segment.mode}
                  title={
                    registryValueLabel('mode', route_segment.mode, locale) ??
                    modes[route_segment.mode]
                  }
                  index={index}
                />
                <span className="route-summary-meta">
                  <span>
                    {routeDirection({ ...route_segment, plan: sharedStage.plan }, locale)}
                  </span>
                  <span className="route-summary-carrier">
                    {carrier?.name || translate('forms.carrierNotSelected')}
                  </span>
                  {route_segment.rail && (
                    <>
                      {' '}
                      · ETD {route_segment.rail.etd?.split('-').reverse().join('.') || '—'} · ETA{' '}
                      {route_segment.rail.eta?.split('-').reverse().join('.') || '—'}
                    </>
                  )}
                </span>
              </summary>
              <div className="route-fields">
                {sharedStage.plan && (
                  <section className="route-plan-source">
                    <h4>{translate('route.sourcePlan')}</h4>
                    <RoutePlanView value={sharedStage.plan} />
                  </section>
                )}
                <div className="route-contractor-field">
                  <CustomerSelect
                    label={translate('registryValue.roles.carrier')}
                    items={customers}
                    session={session}
                    disabled={disabled}
                    value={route_segment.contractor_id ?? ''}
                    onChange={(id) =>
                      update(index, { ...route_segment, contractor_id: id || undefined })
                    }
                  />
                </div>

                {route_segment.mode === 'international_road' ||
                route_segment.mode === 'road' ||
                route_segment.mode === 'pickup' ? (
                  <RoadFields
                    international={route_segment.mode === 'international_road'}
                    road={route_segment.international_road}
                    pickup={route_segment.pickup}
                    session={session}
                    customers={customers}
                    onRoad={(international_road) =>
                      update(index, {
                        ...route_segment,
                        international_road: Object.values(international_road).some(
                          (value) => value !== undefined,
                        )
                          ? international_road
                          : undefined,
                      })
                    }
                    onPickup={(pickup) => update(index, { ...route_segment, pickup })}
                  />
                ) : (
                  <RailFields
                    value={route_segment.rail ?? {}}
                    session={session}
                    onChange={(rail) => {
                      const filled = Object.values(rail).some((value) => value !== undefined);
                      update(index, {
                        ...route_segment,
                        rail: filled ? rail : undefined,
                      });
                    }}
                  />
                )}
              </div>
            </details>
          );
        })}
      </fieldset>
      {!segments.length && <p className="hint">{translate('forms.setTheRouteInTheShipment')}</p>}
    </div>
  );
}
