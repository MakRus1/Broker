import type { ShipmentRouteSegment } from '../routes/types';
import type {
  SalesStage,
  SalesSettings,
  SalesCard,
  InquiryStatus,
  PlannedContainer,
  Inquiry,
} from '../../shared/api/bff';
export type { SalesStage, SalesSettings, SalesCard, InquiryStatus, PlannedContainer, Inquiry };
export type SalesEntity = SalesCard | Inquiry;
export type SalesResource = 'cards' | 'inquiries';
export const statuses: InquiryStatus[] = ['draft', 'in_progress', 'agreed', 'rejected'];
export function saveSalesBody(value: SalesEntity) {
  const { revision, organization_id: _organization, ...body } = value;
  if ('number' in body) {
    const {
      accepted_proposal_id: _proposal,
      accepted_proposal_revision: _proposalRevision,
      number: _number,
      conversion_error: _conversionError,
      shipment_id: _shipment,
      converting: _converting,
      ...fields
    } = body;
    return { ...fields, expected_revision: revision };
  }
  return { ...body, expected_revision: revision };
}
