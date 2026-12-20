import { useMemo } from 'react';
import { generateQrMatrix, qrMatrixToSvgPath } from '../lib/qr';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  buildInvoiceUrl,
  formatCOP,
  formatDateTimeCO,
  formatWhatsAppDisplay,
  getDefaultReceiptSettings,
  type Order,
  type PaymentMethod,
  type PublicInvoice,
  type ReceiptSettings,
} from '../types/store';

export interface InvoiceSheetData {
  invoiceNumber: string;
  invoiceToken?: string | null;
  orderNumber: string;
  issuedAt: string;
  status: string;
  paymentStatus: 'pagada' | 'pendiente' | 'anulada';
  voidReason?: string;
  sellerName?: string;
  zoneName?: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'domicilio' | 'recoger';
  city: string;
  address: string;
  paymentMethod: PaymentMethod;
  items: Order['items'];
  subtotal: number;
  shippingCost: number;
  total: number;
  storeName: string;
  storeWhatsAppNumber: string;
  receipt?: ReceiptSettings;
}

export function orderToInvoiceSheetData(
  order: Order,
  storeName: string,
  storeWhatsAppNumber: string,
  receipt?: ReceiptSettings
): InvoiceSheetData {
  return {
    invoiceNumber: order.invoiceNumber || `BORRADOR-${order.orderNumber}`,
    invoiceToken: order.invoiceToken,
    orderNumber: order.orderNumber,
    issuedAt: order.invoicedAt || order.updatedAt || order.createdAt,
    status: order.status,
    paymentStatus: order.paymentStatus,
    voidReason: order.voidReason,
    sellerName: order.sellerName,
    zoneName: order.zoneName,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryType: order.deliveryType,
    city: order.city,
    address: order.address,
    paymentMethod: order.paymentMethod,
    items: order.items,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    total: order.total,
    storeName,
    storeWhatsAppNumber,
    receipt: receipt || getDefaultReceiptSettings(storeName),
  };
}

export function publicInvoiceToSheetData(inv: PublicInvoice): InvoiceSheetData {
  return { ...inv };
}

export function InvoiceSheet({ data }: { data: InvoiceSheetData }) {
  const receipt = data.receipt || getDefaultReceiptSettings(data.storeName);

  const statusBadgeClass =
    data.paymentStatus === 'pagada'
      ? 'bg-[#E9F5EE] text-[#15693A] border-[#B6E0C6]'
      : data.paymentStatus === 'anulada'
        ? 'bg-[#FDECEA] text-[#8C2D25] border-[#F3C6C1]'
        : 'bg-[#FFF8EB] text-[#9A5B00] border-[#F1DFBA]';

  const qrSvg = useMemo(() => {
    if (!receipt.includeQr || !data.invoiceToken) return null;
    try {
      const url = buildInvoiceUrl(data.invoiceToken, receipt.qrBaseUrl || undefined);
      const matrix = generateQrMatrix(url);
      if (matrix.length === 0) return null;
      return { size: matrix.length, path: qrMatrixToSvgPath(matrix) };
    } catch {
      return null;
    }
  }, [receipt.includeQr, receipt.qrBaseUrl, data.invoiceToken]);

  return (
    <div className="bg-white text-[#141414] p-6 sm:p-8 space-y-6 border-t-4 border-[#D4A24C] print:border-t-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E5E5E1]">
        <div className="flex items-start gap-3">
          {receipt.logoUrl && (
            <img
              src={receipt.logoUrl}
              alt={receipt.businessName}
              className="h-12 w-12 rounded-md object-cover border border-[#D4A24C]/40"
            />
          )}
          <div>
            <p
              className="text-2xl font-semibold tracking-tight text-[#141414]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {receipt.businessName || data.storeName}
            </p>
            <p className="mt-0.5 text-xs text-[#61615C]">
              {receipt.subtitle || 'Comprobante de compra / Factura de venta'}
            </p>
            {receipt.taxId && (
              <p className="mt-0.5 text-xs font-mono text-[#52524E]">NIT/DOC: {receipt.taxId}</p>
            )}
            {receipt.address && (
              <p className="text-xs text-[#61615C]">{receipt.address}</p>
            )}
            {(receipt.phones || data.storeWhatsAppNumber) && (
              <p className="text-xs font-mono text-[#52524E] tabular-nums">
                {receipt.phones || `WhatsApp: ${formatWhatsAppDisplay(data.storeWhatsAppNumber)}`}
              </p>
            )}
          </div>
        </div>

        <div className="sm:text-right space-y-1">
          <p className="text-xs text-[#61615C]">Factura N.º</p>
          <p className="text-lg font-mono font-semibold text-[#141414] tabular-nums">
            {data.invoiceNumber}
          </p>
          <p className="text-xs text-[#61615C] tabular-nums">
            Pedido {data.orderNumber} · {formatDateTimeCO(data.issuedAt)}
          </p>
          <span
            className={`inline-block mt-1 px-2.5 py-0.5 rounded border text-[11px] font-semibold uppercase tracking-wide ${statusBadgeClass}`}
          >
            {PAYMENT_STATUS_LABELS[data.paymentStatus]}
          </span>
        </div>
      </div>

      {data.paymentStatus === 'anulada' && data.voidReason && (
        <div className="p-3 rounded-md bg-[#FDECEA] border border-[#F3C6C1] text-xs text-[#8C2D25]">
          <strong>Motivo de anulación:</strong> {data.voidReason}
        </div>
      )}

      {/* Customer & Payment Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
        <div className="space-y-1">
          <p className="font-semibold text-[#141414] uppercase tracking-wide text-[10px]">
            Cliente
          </p>
          <p className="text-sm font-semibold text-[#141414]">{data.customerName}</p>
          {data.customerPhone && (
            <p className="text-[#52524E] font-mono tabular-nums">{data.customerPhone}</p>
          )}
          {data.sellerName && (
            <p className="text-[#61615C]">
              Atendió: <span className="font-medium text-[#141414]">{data.sellerName}</span>
              {data.zoneName ? ` · ${data.zoneName}` : ''}
            </p>
          )}
        </div>

        <div className="space-y-1 sm:text-right">
          <p className="font-semibold text-[#141414] uppercase tracking-wide text-[10px]">
            Entrega y pago
          </p>
          <p className="text-[#3A3A36]">
            {data.deliveryType === 'recoger'
              ? data.zoneName || 'Punto de venta / Recoger en tienda'
              : `${data.city}${data.address ? ` — ${data.address}` : ''}`}
          </p>
          <p className="text-[#52524E]">
            Pago:{' '}
            <span className="font-semibold text-[#141414]">
              {PAYMENT_METHOD_LABELS[data.paymentMethod] || data.paymentMethod}
            </span>
          </p>
        </div>
      </div>

      {/* Items Table */}
      <div className="overflow-x-auto border-y border-[#E5E5E1]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E5E1] text-[#61615C]">
              <th className="py-2.5 pr-3 font-medium">Producto</th>
              <th className="py-2.5 px-3 font-medium text-center">Talla</th>
              <th className="py-2.5 px-3 font-medium text-center">Cant.</th>
              <th className="py-2.5 px-3 font-medium text-right">Precio unit.</th>
              <th className="py-2.5 pl-3 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEFED]">
            {data.items.map((item, idx) => (
              <tr key={`${item.productId}-${item.size}-${idx}`}>
                <td className="py-3 pr-3">
                  <p className="font-semibold text-[#141414]">{item.name}</p>
                  <p className="text-[11px] text-[#61615C]">
                    {item.brand}
                    {item.color ? ` · ${item.color}` : ''}
                  </p>
                </td>
                <td className="py-3 px-3 text-center font-mono tabular-nums">{item.size}</td>
                <td className="py-3 px-3 text-center font-mono tabular-nums">{item.quantity}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatCOP(item.unitPrice)}
                </td>
                <td className="py-3 pl-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                  {formatCOP(item.unitPrice * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals + QR */}
      <div className="flex flex-col-reverse sm:flex-row items-center sm:items-end justify-between gap-6">
        {qrSvg ? (
          <div className="flex items-center gap-3">
            <svg
              viewBox={`-2 -2 ${qrSvg.size + 4} ${qrSvg.size + 4}`}
              className="w-20 h-20 border border-[#E5E5E1] rounded"
              role="img"
              aria-label="Código QR de verificación"
            >
              <rect x="-2" y="-2" width={qrSvg.size + 4} height={qrSvg.size + 4} fill="#ffffff" />
              <path d={qrSvg.path} fill="#000000" />
            </svg>
            <div className="text-[11px] text-[#61615C] max-w-[170px]">
              <p className="font-semibold text-[#141414]">Validación QR</p>
              <p>Escanea para confirmar el estado de pago y autenticidad de esta factura.</p>
            </div>
          </div>
        ) : (
          <div />
        )}

        <div className="w-full sm:w-72 space-y-1.5 text-xs">
          <div className="flex justify-between text-[#52524E] tabular-nums">
            <span>Subtotal</span>
            <span>{formatCOP(data.subtotal)}</span>
          </div>
          <div className="flex justify-between text-[#52524E] tabular-nums">
            <span>Envío</span>
            <span>{data.shippingCost === 0 ? 'Gratis' : formatCOP(data.shippingCost)}</span>
          </div>
          <div className="pt-2 border-t border-[#E5E5E1] flex justify-between text-base font-semibold text-[#141414] tabular-nums">
            <span>Total</span>
            <span>{formatCOP(data.total)}</span>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-[#EFEFED] text-center space-y-1">
        <p className="text-xs font-medium text-[#141414]">
          {receipt.farewellMessage || `¡Gracias por comprar en ${data.storeName}!`}
        </p>
        {receipt.legalNote && (
          <p className="text-[11px] text-[#7A7A75]">{receipt.legalNote}</p>
        )}
      </div>
    </div>
  );
}
