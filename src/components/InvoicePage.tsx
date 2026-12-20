import { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { PublicInvoice } from '../types/store';
import { InvoiceSheet, publicInvoiceToSheetData } from './InvoiceSheet';

interface InvoicePageProps {
  token: string;
  onGoHome: () => void;
}

export function InvoicePage({ token, onGoHome }: InvoicePageProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/invoices/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.invoice) {
          throw new Error(data.error || 'Factura no encontrada.');
        }
        return data.invoice as PublicInvoice;
      })
      .then((inv) => {
        if (active) setInvoice(inv);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar la factura.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-24 px-6 text-center text-sm text-[#61615C]">
        Cargando factura...
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="max-w-md mx-auto py-24 px-6 text-center space-y-4">
        <p className="text-lg font-semibold text-[#141414]">Factura no disponible</p>
        <p className="text-sm text-[#61615C]">
          {error || 'El enlace de la factura no es válido o fue retirado.'}
        </p>
        <button
          type="button"
          onClick={onGoHome}
          className="h-10 px-5 text-xs font-semibold bg-[#141414] text-white rounded-md hover:bg-[#2A2A28] cursor-pointer"
        >
          Ir a la tienda
        </button>
      </div>
    );
  }

  const statusColor =
    invoice.paymentStatus === 'pagada'
      ? 'bg-[#E9F5EE] border-[#B6E0C6] text-[#15693A]'
      : invoice.paymentStatus === 'anulada'
        ? 'bg-[#FDECEA] border-[#F3C6C1] text-[#8C2D25]'
        : 'bg-[#FFF8EB] border-[#F1DFBA] text-[#9A5B00]';
  const statusLabel =
    invoice.paymentStatus === 'pagada'
      ? 'Factura Pagada y Verificada'
      : invoice.paymentStatus === 'anulada'
        ? 'Factura Anulada'
        : 'Pago Pendiente';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 print-only-sheet">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52524E] hover:text-[#141414] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a {invoice.storeName}</span>
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#141414] text-white rounded-md hover:bg-[#2A2A28] cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Imprimir / Descargar PDF</span>
        </button>
      </div>

      <div className={`no-print mb-4 px-4 py-3 rounded-lg border text-xs font-semibold flex items-center justify-between ${statusColor}`}>
        <span>{statusLabel}</span>
        <span className="font-mono">{invoice.invoiceNumber}</span>
      </div>

      <div className="border border-[#E5E5E1] rounded-xl overflow-hidden shadow-xs print-only-sheet">
        <InvoiceSheet data={publicInvoiceToSheetData(invoice)} />
      </div>
    </div>
  );
}
