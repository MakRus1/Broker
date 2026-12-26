import type { ProposalInput, ProposalTotal, Proposal } from '../../shared/api/bff';
// Черновик предложения в форме: дату расчёта можно стереть, при сохранении она обязательна.
export type ProposalDraft = Omit<ProposalInput, 'calculation_date'> & {
  calculation_date?: ProposalInput['calculation_date'];
};
export function proposalMargin(total: ProposalTotal): string {
  if (!total.sale.net_minor) return '—';
  const margin = (
    ((total.sale.net_minor - total.purchase.net_minor) / total.sale.net_minor) *
    100
  ).toFixed(1);
  return `${margin === '-0.0' ? '0.0' : margin}%`;
}
export function copyProposal(value: Proposal): ProposalInput {
  return { ...structuredClone(value.input), id: crypto.randomUUID() };
}
