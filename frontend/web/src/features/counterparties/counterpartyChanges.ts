import type { HistoryChange } from '../../shared/api/bff';
import { translate, type Locale, type MessageKey } from '../../../../shared/i18n/catalog';
import { registryValueLabel } from '../registry/registryLabels';
import type { HistoryValueFormat } from '../../shared/ui/record/HistoryChanges';
import { counterpartyRoles } from './counterparties';

export interface CounterpartyEvent {
  id: number;
  action: string;
  actor: string;
  actor_name?: string;
  occurred_at: string;
  revision?: number;
  changes: HistoryChange[];
}
export function counterpartyActions(locale: Locale = 'ru'): Record<string, string> {
  return {
    create_counterparty: translate(locale, 'counterparty.counterpartyCreated'),
    update_counterparty: translate(locale, 'counterparty.detailsUpdated'),
    archive_counterparty: translate(locale, 'counterparty.counterpartyArchived'),
    restore_counterparty: translate(locale, 'counterparty.counterpartyRestored'),
  };
}
/** Подписи полей карточки контрагента в истории. */
export const counterpartyHistoryFields: Readonly<Record<string, MessageKey>> = {
  name: 'registryField.name',
  legal_name: 'counterparty.legalName',
  country_code: 'registryField.country_code',
  tax_id: 'counterparty.taxIDINN',
  kpp: 'counterparty.kpp',
  registration_id: 'counterparty.registrationNumberOGRN',
  legal_address: 'counterparty.registeredAddress',
  roles: 'registryField.roles',
  contacts: 'counterparty.contacts',
  logist: 'shipment.logist',
  archived: 'registryField.archived',
  own_company: 'registryField.own_company_id',
};
/** Пустые роли и контакты подписываются по-своему, роли без перевода — по справочнику. */
export const counterpartyHistoryFormat: HistoryValueFormat = (change, values, locale) => {
  if (change.field === 'roles')
    return (
      values
        .map(
          (role) =>
            registryValueLabel('roles', role, locale) ??
            (counterpartyRoles as Record<string, string>)[role] ??
            role,
        )
        .join(', ') || translate(locale, 'counterparty.notAssigned')
    );
  if (change.field === 'contacts' && !values.length)
    return translate(locale, 'counterparty.noContacts');
  return undefined;
};
