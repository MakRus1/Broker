import type { FinancialLabel } from '../finance/labels/financialLabels';
import type {
  ProposalPrice,
  ProposalLine,
  ProposalInput,
  ProposalAmounts,
  ProposalTotal,
  Proposal,
} from '../../shared/api/bff';
export type {
  ProposalPrice,
  ProposalLine,
  ProposalInput,
  ProposalAmounts,
  ProposalTotal,
  Proposal,
};
// Черновик предложения в форме: дату расчёта можно стереть, при сохранении она обязательна.
export type ProposalDraft = Omit<ProposalInput, 'calculation_date'> & {
  calculation_date?: ProposalInput['calculation_date'];
};
export function proposalMargin(total: ProposalTotal): string {
  if (!total.sale.net_minor) return '—';
  return (
    (((total.sale.net_minor - total.purchase.net_minor) / total.sale.net_minor) * 100).toFixed(1) +
    '%'
  );
}
export function copyProposal(value: Proposal): ProposalInput {
  return { ...structuredClone(value.input), id: crypto.randomUUID() };
}
