import { translate, type Locale } from '../../../shared/i18n/catalog';
import { canOpenWorkspace } from './workspaceSections';
import type { PermissionCode } from '../shared/api/generated/permissions';

export type WorkspaceTab = { id: string; route: string; title: string };

export function workspaceStorageKey(subject: string, organization: string, actor = subject) {
  return `broker:workspaces:v2:${JSON.stringify([subject, organization, actor])}`;
}

export function clearPreviousWorkspaces(
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'>,
  scope: string,
) {
  const keep = new Set([scope, scope + ':active', scope + ':history', scope + ':scroll']);
  // Удаление сдвигает индексы. Учитываем также старые ключи без организации.
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (!key || keep.has(key)) continue;
    if (key.startsWith('broker:workspaces:') || key.startsWith('broker:recent-owner:'))
      storage.removeItem(key);
  }
  storage.removeItem('broker:login-return');
  storage.removeItem('broker:workspace-entry');
}

export function serializeWorkspaces(tabs: readonly WorkspaceTab[]) {
  // Подпись документа заново приходит из карточки после проверки доступа.
  return JSON.stringify(tabs.map(({ route }) => route));
}

export function workspaceAddress(
  address: string,
  scope: string,
  state: { workspaceOwner?: string; workspaceRoute?: string } | null,
) {
  if (address === '/') return address;
  if (state?.workspaceOwner && state.workspaceOwner !== scope && state.workspaceRoute === address)
    return '';
  return address;
}

export function restoreWorkspaceSession(
  raw: string | null,
  current: string,
  saved: string | null,
  permissions: readonly PermissionCode[],
) {
  const start = initialWorkspaceRoute(current, saved);
  const route = !current && !canOpenWorkspace(start, permissions) ? '/' : start;
  const tabs = restoreWorkspaces(raw, '/').filter((tab) =>
    canOpenWorkspace(tab.route, permissions),
  );
  return {
    route,
    tabs: canOpenWorkspace(route, permissions) ? openWorkspace(tabs, route) : tabs,
  };
}

export function restoreWorkspaceHistory(raw: string | null, tabs: readonly WorkspaceTab[]) {
  try {
    const entries: unknown = JSON.parse(raw ?? 'null');
    if (!Array.isArray(entries)) return [];
    const available = new Set(tabs.map((tab) => tab.id));
    return entries.filter((id): id is string => typeof id === 'string' && available.has(id));
  } catch {
    return [];
  }
}

// Возврат после повторного входа привязан к прежней сессии. Внешняя ссылка
// до авторизации ещё не имеет владельца и проверяется по правам после входа.
export function workspaceLoginRoute(raw: string | null, scope: string) {
  try {
    const entry = JSON.parse(raw ?? 'null');
    if (entry?.address === '/') return '/';
    if (typeof entry?.address !== 'string' || !isWorkspaceRoute(entry.address)) return '';
    return entry.owner === undefined || entry.owner === scope ? entry.address : '';
  } catch {
    return '';
  }
}

// Повторный переход из реестра к изменённому документу сохраняет редактор.
// Явная отмена меняет маршрут самой вкладки до перехода.
export function workspaceNavigation(target: string, opened: string | undefined, dirty: boolean) {
  return dirty && opened && workspaceId(opened) === target ? opened : target;
}

export function isWorkspaceRoute(route: string): boolean {
  return /^\/(shipments|transportations|counterparties|bank-accounts|sales|inquiries|rfqs|contracts|service-charges|financial-labels|incoming-invoices|outgoing-invoices|receipts|disbursements)(?:\/(?:new(?:\/[0-9a-f-]{36})?|[0-9a-f-]{36})(?:\/(?:route|edit))?)?$/i.test(
    route,
  );
}

export function initialWorkspaceRoute(current: string, saved: string | null): string {
  if (current) return current;
  return saved && isWorkspaceRoute(saved) ? saved : '/';
}

export function workspaceId(route: string) {
  return route.replace(/\/(edit|route)$/, '');
}
export function workspaceTitle(route: string, locale: Locale = 'ru') {
  if (/^\/shipments\/new(?:\/|$)/.test(route)) return translate(locale, 'entity.newShipment');
  if (route === '/service-charges') return translate(locale, 'nav.serviceCharges');
  if (route.startsWith('/service-charges/')) return translate(locale, 'entity.serviceCharge');
  if (route === '/financial-labels') return translate(locale, 'nav.financialLabels');
  if (/^\/financial-labels\/new(?:\/|$)/.test(route))
    return translate(locale, 'entity.newFinancialLabel');
  if (route.startsWith('/financial-labels/')) return translate(locale, 'entity.financialLabel');
  if (route === '/incoming-invoices') return translate(locale, 'nav.incomingInvoices');
  if (route === '/outgoing-invoices') return translate(locale, 'nav.outgoingInvoices');
  if (/^\/(incoming|outgoing)-invoices\/new(?:\/|$)/.test(route))
    return translate(locale, 'entity.newInvoice');
  if (/^\/(incoming|outgoing)-invoices\//.test(route)) return translate(locale, 'entity.invoice');
  if (route === '/disbursements') return translate(locale, 'nav.disbursements');
  if (route === '/disbursements/new') return translate(locale, 'entity.newDisbursement');
  if (route.startsWith('/disbursements/')) return translate(locale, 'entity.disbursement');
  if (route === '/receipts') return translate(locale, 'nav.receipts');
  if (route === '/receipts/new') return translate(locale, 'entity.newReceipt');
  if (route.startsWith('/receipts/')) return translate(locale, 'entity.receipt');
  if (route.startsWith('/sales')) return translate(locale, 'sales.funnel');
  if (route.startsWith('/rfqs/')) return translate(locale, 'rfq.title');
  if (route.startsWith('/inquiries')) return translate(locale, 'sales.inquiries');
  if (route === '/contracts') return translate(locale, 'nav.contracts');
  if (/^\/contracts\/new(?:\/|$)/.test(route)) return translate(locale, 'entity.newContract');
  if (route.startsWith('/contracts/')) return translate(locale, 'entity.contract');
  if (route === '/shipments') return translate(locale, 'nav.shipments');
  if (route.startsWith('/transportations/new/'))
    return translate(locale, 'entity.newTransportation');
  if (route === '/transportations') return translate(locale, 'nav.transportations');
  if (route.startsWith('/bank-accounts/new/'))
    return translate(locale, 'counterparty.newBankAccount');
  if (route === '/counterparties') return translate(locale, 'nav.counterparties');
  if (/^\/counterparties\/new(?:\/|$)/.test(route))
    return translate(locale, 'entity.newCounterparty');
  if (route.startsWith('/shipments/')) return translate(locale, 'field.shipment');
  if (route.startsWith('/transportations/')) return translate(locale, 'entity.transportation');
  return translate(locale, 'entity.counterparty');
}
export function openWorkspace(tabs: WorkspaceTab[], route: string): WorkspaceTab[] {
  if (route === '/' || !route) return tabs;
  const id = workspaceId(route);
  const existing = tabs.find((tab) => tab.id === id);
  if (existing?.route === route) return tabs;
  if (existing) return tabs.map((tab) => (tab.id === id ? { ...tab, route } : tab));
  return [...tabs, { id, route, title: workspaceTitle(route) }];
}

export function replaceWorkspace(
  tabs: WorkspaceTab[],
  previous: string,
  route: string,
  title: string,
): WorkspaceTab[] {
  const id = workspaceId(route);
  return tabs
    .filter((tab) => tab.id === previous || tab.id !== id)
    .map((tab) => (tab.id === previous ? { id, route, title } : tab));
}

export function moveWorkspace(
  tabs: WorkspaceTab[],
  source: string,
  target: string,
  side: 'before' | 'after',
): WorkspaceTab[] {
  if (source === target) return tabs;
  const moving = tabs.find((tab) => tab.id === source);
  if (!moving || !tabs.some((tab) => tab.id === target)) return tabs;
  const result = tabs.filter((tab) => tab.id !== source);
  const index = result.findIndex((tab) => tab.id === target);
  result.splice(index + (side === 'after' ? 1 : 0), 0, moving);
  return result;
}

export function restoreWorkspaces(raw: string | null, route: string): WorkspaceTab[] {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!Array.isArray(saved)) return openWorkspace([], route);
    const tabs: WorkspaceTab[] = [];
    for (const value of saved) {
      const route = typeof value === 'string' ? value : value?.route;
      if (typeof route !== 'string' || !isWorkspaceRoute(route)) continue;
      const id = workspaceId(route);
      if (tabs.some((tab) => tab.id === id)) continue;
      const title = typeof value.title === 'string' ? value.title : workspaceTitle(route);
      tabs.push({ id, route, title });
    }
    return openWorkspace(tabs, route);
  } catch {
    return openWorkspace([], route);
  }
}

export function localizedWorkspaceTitle(tab: WorkspaceTab, locale: Locale): string {
  return tab.title === workspaceTitle(tab.route) ? workspaceTitle(tab.route, locale) : tab.title;
}

export function rememberWorkspace(history: readonly string[], id: string): string[] {
  return [...history.filter((entry) => entry !== id), id];
}

export function workspaceAfterClose(
  tabs: readonly WorkspaceTab[],
  closed: string,
  history: readonly string[],
): string {
  const remaining = tabs.filter((tab) => tab.id !== closed);
  for (let index = history.length - 1; index >= 0; --index) {
    const previous = remaining.find((tab) => tab.id === history[index]);
    if (previous) return previous.route;
  }
  const index = tabs.findIndex((tab) => tab.id === closed);
  return remaining[Math.max(0, index - 1)]?.route ?? '/';
}
