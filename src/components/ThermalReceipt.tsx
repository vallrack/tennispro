import { useMemo } from 'react';
import { generateQrMatrix, qrMatrixToSvgPath } from '../lib/qr';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  buildInvoiceUrl,
  formatCOP,
  formatDateTimeCO,
  type OrderItem,
  type PaymentMethod,
  type ReceiptSettings,
} from '../types/store';

export interface ThermalReceiptData {
  invoiceNumber: string;
  orderNumber: string;
  issuedAt: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'pagada' | 'pendiente' | 'anulada';
  sellerName?: string;
  zoneName?: string;
  customerName?: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  amountReceived?: number | null;
  changeAmount?: number | null;
  invoiceToken?: string | null;
}

interface ThermalReceiptProps {
  receipt: ReceiptSettings;
  data: ThermalReceiptData;
  widthOverride?: '58mm' | '80mm';
}

export function ThermalReceipt({ receipt, data, widthOverride }: ThermalReceiptProps) {
  const width = widthOverride || receipt.printerWidth || '58mm';
  const is80 = width === '80mm';

  const qrUrl = useMemo(() => {
    if (!receipt.includeQr) return '';
    if (data.invoiceToken) {
      return buildInvoiceUrl(data.invoiceToken, receipt.qrBaseUrl || undefined);
    }
    const base = (receipt.qrBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
    return `${base}/factura/muestra-${data.invoiceNumber.replace(/[^a-zA-Z0-9]/g, '')}`;
  }, [receipt.includeQr, receipt.qrBaseUrl, data.invoiceToken, data.invoiceNumber]);

  const qrData = useMemo(() => {
    if (!qrUrl) return null;
    try {
      const matrix = generateQrMatrix(qrUrl);
      if (matrix.length === 0) return null;
      return { size: matrix.length, path: qrMatrixToSvgPath(matrix) };
    } catch {
      return null;
    }
  }, [qrUrl]);

  return (
    <div
      className={`bg-white text-black mx-auto shadow-lg font-mono leading-tight max-w-full ${
        is80 ? 'w-[300px] p-5 text-[11px] thermal-print-80' : 'w-[228px] p-3.5 text-[10px] thermal-print-58'
      }`}
    >
      {/* Header */}
      <div className="text-center space-y-1">
        {receipt.logoUrl && (
          <img
            src={receipt.logoUrl}
            alt={receipt.businessName}
            className="mx-auto max-h-12 max-w-[120px] object-contain grayscale mb-1.5"
          />
        )}
        <p className={`font-bold uppercase tracking-wide ${is80 ? 'text-[14px]' : 'text-[12px]'}`}>
          {receipt.businessName}
        </p>
        {receipt.subtitle && <p className="text-[9.5px] opacity-85">{receipt.subtitle}</p>}
        {receipt.taxId && <p className="text-[9.5px]">NIT/DOC: {receipt.taxId}</p>}
        {receipt.address && <p className="text-[9.5px]">{receipt.address}</p>}
        {receipt.phones && <p className="text-[9.5px]">Tel: {receipt.phones}</p>}
      </div>

      <hr className="border-t border-dashed border-black/60 my-2.5" />

      {/* Meta */}
      <div className="text-center space-y-0.5">
        <p className="font-bold">FACTURA N.º: {data.invoiceNumber}</p>
        <p className="text-[9.5px]">{formatDateTimeCO(data.issuedAt)}</p>
        <p className="text-[9.5px]">
          Atendió: {data.sellerName || 'Caja'}
          {data.zoneName ? ` | ${data.zoneName}` : ''}
        </p>
        {data.customerName && <p className="text-[9.5px]">Cliente: {data.customerName}</p>}
      </div>

      <hr className="border-t border-dashed border-black/60 my-2.5" />

      {/* Items */}
      <div className="space-y-1.5">
        {data.items.map((item, idx) => (
          <div key={`${item.productId}-${item.size}-${idx}`} className="flex justify-between gap-2">
            <span className="break-words min-w-0">
              {item.quantity}× {item.name}
              {item.size ? ` (T${item.size}${item.color ? ` ${item.color}` : ''})` : ''}
            </span>
            <span className="font-bold shrink-0 tabular-nums">
              {formatCOP(item.unitPrice * item.quantity)}
            </span>
          </div>
        ))}
      </div>

      <hr className="border-t border-dashed border-black/60 my-2.5" />

      {/* Totals */}
      <div className="space-y-1">
        <div className="flex justify-between tabular-nums">
          <span>Subtotal:</span>
          <span>{formatCOP(data.subtotal)}</span>
        </div>
        {data.shippingCost > 0 && (
          <div className="flex justify-between tabular-nums">
            <span>Envío:</span>
            <span>{formatCOP(data.shippingCost)}</span>
          </div>
        )}
        <div className={`flex justify-between font-bold pt-1 border-t border-black/30 tabular-nums ${is80 ? 'text-[13px]' : 'text-[12px]'}`}>
          <span>TOTAL:</span>
          <span>{formatCOP(data.total)}</span>
        </div>
        <div className="flex justify-between uppercase pt-0.5 text-[9.5px]">
          <span>Pago:</span>
          <span className="font-bold">
            {PAYMENT_METHOD_LABELS[data.paymentMethod] || data.paymentMethod}
          </span>
        </div>
        {data.amountReceived !== null && data.amountReceived !== undefined && data.amountReceived > 0 && (
          <>
            <div className="flex justify-between text-[9.5px] tabular-nums">
              <span>Recibido:</span>
              <span>{formatCOP(data.amountReceived)}</span>
            </div>
            <div className="flex justify-between text-[9.5px] font-bold tabular-nums">
              <span>Cambio:</span>
              <span>{formatCOP(data.changeAmount || 0)}</span>
            </div>
          </>
        )}
        <div className="text-center pt-1">
          <span className="inline-block border border-black px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider">
            {PAYMENT_STATUS_LABELS[data.paymentStatus]}
          </span>
        </div>
      </div>

      {/* QR Code */}
      {receipt.includeQr && qrData && (
        <>
          <div className="mt-3 pt-2 flex flex-col items-center">
            <svg
              viewBox={`-2 -2 ${qrData.size + 4} ${qrData.size + 4}`}
              className={is80 ? 'w-32 h-32' : 'w-28 h-28'}
              role="img"
              aria-label="Código QR de validación de factura"
            >
              <rect x="-2" y="-2" width={qrData.size + 4} height={qrData.size + 4} fill="#ffffff" />
              <path d={qrData.path} fill="#000000" />
            </svg>
            <p className="mt-1 text-[9px] font-bold text-center">Escanea para validar pago</p>
          </div>
        </>
      )}

      <hr className="border-t border-dashed border-black/60 my-2.5" />

      {/* Footer */}
      <div className="text-center space-y-1">
        {receipt.farewellMessage && <p className="font-bold">{receipt.farewellMessage}</p>}
        {receipt.legalNote && <p className="text-[8.5px] opacity-80 leading-snug">{receipt.legalNote}</p>}
      </div>
    </div>
  );
}
