import { api } from '../../../../shared/api/bff';
import { useLocalization } from '../../../localization/Localization';
import './invoicePrint.css';
import { useState } from 'react';
import type { Session } from '../../../../shared/api/session';
import type { Invoice } from '../invoices';
import type { InvoicePrintData } from './invoicePdf';
export function InvoicePdfButton({ invoice, session }: { invoice: Invoice; session: Session }) {
  const { translate } = useLocalization();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const data = await api('/api/v1/invoices/print-data', session, {
              id: invoice.id,
              revision: invoice.revision,
            });
            const { downloadInvoicePdf } = await import('./downloadInvoicePdf');
            await downloadInvoicePdf(data);
          } catch (error) {
            setError(
              error instanceof Error ? error.message : translate('forms.couldNotDownloadPdf'),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? translate('forms.preparingPDF') : translate('forms.downloadPDF')}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
