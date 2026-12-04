import { useLocalization } from '../localization/Localization';
import { registryValueLabel } from '../registry/registryLabels';
import { RegistryTable, useRegistryColumns, type RegistryColumn } from '../registry/RegistryTable';
import { calendarDate } from '../../shared/dates/calendar';
import { routePoint } from './transportation';
import { RegistryRoute } from '../routes/RegistryRoute';
import { ownership } from '../routes/logisticsLabels';
import type { TransportationRegistryRow } from '../../shared/api/bff';

export const transportationColumns: RegistryColumn<TransportationRegistryRow>[] = [
  {
    id: 'container_number',
    labelKey: 'entity.transportation',
    filterFields: ['container_number', 'type', 'hazardous'],
    cellClassName: 'transportation-number-cell',
    width: 250,
    required: true,
    sort: 'container_number',
    render: (item) => <TransportationIdentity item={item} />,
  },
  {
    id: 'container_type',
    labelKey: 'registryField.container',
    filterFields: ['container_type', 'container_ownership'],
    cellClassName: 'transportation-container-cell',
    width: 180,
    sort: 'container_type',
    render: (item) => (
      <>
        {item.container_type_code ? (
          <strong>{item.container_type_code}</strong>
        ) : (
          <span className="registry-muted">—</span>
        )}
        {item.container_ownership && (
          <span className="registry-ownership">{ownership[item.container_ownership]}</span>
        )}
      </>
    ),
  },
  {
    id: 'shipment_number',
    labelKey: 'registryField.shipmentNumber',
    filterFields: ['shipment_id'],
    width: 160,
    render: (item) =>
      item.shipment_number ? (
        <a
          className="link"
          href={`#/shipments/${item.shipment_id}`}
          onClick={(event) => event.stopPropagation()}
        >
          {item.shipment_number}
        </a>
      ) : (
        <span className="registry-muted">—</span>
      ),
  },
  {
    id: 'customer_name',
    labelKey: 'field.customer',
    filterFields: ['customer_id'],
    width: 220,
    render: (item) => item.customer_name || <span className="registry-muted">—</span>,
  },
  {
    id: 'route',
    labelKey: 'routeFilter.route',
    // Без фильтра колонки: маршрут фильтруется отдельным фильтром маршрута.
    filterFields: false,
    width: 480,
    render: (item) => <RouteRegistrySummary item={item} />,
  },
];

function RouteRegistrySummary({ item }: { item: TransportationRegistryRow }) {
  const { translate } = useLocalization();
  const routeDetail = (stage: TransportationRegistryRow['route_segments'][number]) => {
    if (stage.mode === 'sea')
      return stage.sea_unloading_date
        ? translate('transport.seaUnloadedOn', { date: calendarDate(stage.sea_unloading_date) })
        : translate('transport.seaUnloadingMissing');
    if (stage.mode !== 'international_road') return undefined;

    const road = stage.international_road;
    if (road?.customs_departure_date)
      return translate('transport.customsDepartedOn', {
        date: calendarDate(road.customs_departure_date),
      });
    if (road?.customs_arrival_date)
      return translate('transport.customsArrivedOn', {
        date: calendarDate(road.customs_arrival_date),
      });
  };
  return (
    <RegistryRoute
      segments={item.route_segments.map((stage) => {
        const missing = translate('routeFilter.pointNotSet');
        const origin = routePoint(stage, 'origin').name || stage.plan?.origin_name || missing;
        const destination =
          routePoint(stage, 'destination').name || stage.plan?.destination_name || missing;
        return {
          id: stage.id,
          type: stage.mode,
          detail: routeDetail(stage),
          direction: `${origin} → ${destination}`,
        };
      })}
    />
  );
}

// Перевозки внутри карточки поставки и плана контейнеров: без фильтров и сохранённых колонок.
export function TransportationTable({ items }: { items: TransportationRegistryRow[] }) {
  const columns = useRegistryColumns('', 'transportations', transportationColumns);
  return (
    <RegistryTable
      items={items}
      columns={columns}
      definitions={transportationColumns}
      onOpen={(item) => {
        location.hash = `/transportations/${item.id}`;
      }}
    />
  );
}

function TransportationIdentity({ item }: { item: TransportationRegistryRow }) {
  const { translate, locale } = useLocalization();
  return (
    <>
      <a
        className="link"
        href={`#/transportations/${item.id}`}
        title={item.container_number || translate('filter.noNumber')}
        onClick={(event) => event.stopPropagation()}
      >
        {item.container_number || translate('filter.noNumber')}
      </a>
      <span className="registry-secondary">{registryValueLabel('type', item.type, locale)}</span>
      {item.hazardous && (
        <span className="registry-hazard">{translate('registryField.hazardous')}</span>
      )}
    </>
  );
}
