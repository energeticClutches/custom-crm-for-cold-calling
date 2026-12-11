import { Copy, Printer } from 'lucide-react';
import type { ExportFormat } from '@shared/constants/lead';
import { Button, useToast } from '../../components/ui';
import { api, errorMessage } from '../../services/api';
import { ExportMenu } from '../Leads/ExportMenu';

/** Copy, export to CSV or Excel, and print. */
export function ReportActions({
  disabled,
  text,
  onExport,
}: {
  disabled: boolean;
  /** The report as plain text, built when Copy is pressed. */
  text: () => string;
  onExport: (format: ExportFormat) => Promise<{ filePath: string } | null>;
}) {
  const toast = useToast();

  async function copy() {
    try {
      await api.copyText(text());
      toast.success('Report copied');
    } catch (err) {
      toast.error('Could not copy', errorMessage(err));
    }
  }

  async function exportAs(format: ExportFormat) {
    try {
      const result = await onExport(format);
      if (result) toast.success('Report exported', result.filePath);
    } catch (err) {
      toast.error('Export failed', errorMessage(err));
    }
  }

  return (
    <div className="flex items-center gap-2 print:hidden">
      <Button variant="secondary" icon={<Copy size={15} aria-hidden="true" />} disabled={disabled} onClick={copy}>
        Copy
      </Button>
      <ExportMenu label="Export" disabled={disabled} onExport={exportAs} />
      <Button variant="secondary" icon={<Printer size={15} aria-hidden="true" />} disabled={disabled} onClick={() => window.print()}>
        Print
      </Button>
    </div>
  );
}
