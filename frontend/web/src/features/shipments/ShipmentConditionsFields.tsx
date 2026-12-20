import { RecordField, RecordGrid } from '../../shared/ui/record/RecordGrid';
import { Select } from '../../shared/ui/Select';
import type { Session } from '../../shared/api/session';
import { DirectoryLookup } from '../directories/DirectoryLookup';
import { useLocalization } from '../localization/Localization';
import type { ShipmentDictionaries } from '../../shared/api/bff';

type DictionaryValue = { code: string; name: string };
export type ShipmentConditions = {
  incoterms: string;
  carriage_terms: string;
  loading: string;
  delivery_city: string;
  delivery_country: string;
  delivery_address: string;
};

export function ShipmentConditionsFields({
  value,
  dictionaries,
  session,
  onChange,
  section,
  editing,
}: {
  value: Partial<ShipmentConditions>;
  dictionaries?: ShipmentDictionaries;
  session: Session;
  onChange: (patch: Partial<ShipmentConditions>) => void;
  section: 'terms' | 'delivery';
  editing?: boolean;
}) {
  const { translate } = useLocalization();
  function options(items: DictionaryValue[], current?: string) {
    return [
      { value: '', label: translate('ui.notSelected') },
      ...items.map((item) => ({ value: item.code, label: item.name })),
      ...(current && !items.some((item) => item.code === current)
        ? [{ value: current, label: current }]
        : []),
    ];
  }
  if (section === 'terms') {
    const terms = (['incoterms', 'carriage_terms', 'loading'] as const).map((field) => {
      const label =
        field === 'incoterms'
          ? 'Incoterms'
          : translate(field === 'carriage_terms' ? 'shipment.carriageTerms' : 'shipment.loading');
      const select = (
        <Select
          key={field}
          label={label}
          value={value[field] ?? ''}
          options={options(dictionaries?.[field] ?? [], value[field])}
          disabled={!dictionaries}
          onChange={(next) => onChange({ [field]: next })}
        />
      );
      return editing === undefined ? (
        select
      ) : (
        <RecordField key={field} label={label} value={value[field]}>
          {select}
        </RecordField>
      );
    });
    return editing === undefined ? (
      <div className="shipment-fields three" data-workflow-field="terms">
        {terms}
      </div>
    ) : (
      <RecordGrid editing={editing} columns={3} workflowField="terms">
        {terms}
      </RecordGrid>
    );
  }
  const city = (
    <DirectoryLookup
      session={session}
      kind="cities"
      label={translate('shipment.deliveryCity')}
      value={value.delivery_city ?? ''}
      onChange={(city, country) =>
        onChange({ delivery_city: city, ...(country ? { delivery_country: country } : {}) })
      }
    />
  );
  const country = (
    <label>
      {translate('shipment.countryCode')}
      <input
        maxLength={2}
        pattern="[A-Z]{2}"
        placeholder="RU"
        value={value.delivery_country ?? ''}
        onChange={(event) => onChange({ delivery_country: event.target.value.toUpperCase() })}
      />
    </label>
  );
  const address = (
    <label className="full">
      {translate('shipment.deliveryAddress')}
      <textarea
        maxLength={1000}
        rows={1}
        value={value.delivery_address ?? ''}
        onChange={(event) => onChange({ delivery_address: event.target.value })}
      />
    </label>
  );
  return editing === undefined ? (
    <div className="shipment-fields shipment-delivery-fields" data-workflow-field="delivery">
      {city}
      {country}
      {address}
    </div>
  ) : (
    <RecordGrid editing={editing} columns={3} workflowField="delivery">
      <RecordField label={translate('shipment.city')} value={value.delivery_city} span={2}>
        {city}
      </RecordField>
      <RecordField label={translate('registryField.country_code')} value={value.delivery_country}>
        {country}
      </RecordField>
      <RecordField label={translate('shipment.address')} value={value.delivery_address} span="full">
        {address}
      </RecordField>
    </RecordGrid>
  );
}
