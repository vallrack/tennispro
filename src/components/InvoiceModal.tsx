import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link as LinkIcon,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import {
  buildCustomerInvoiceWhatsAppUrl,
  buildInvoiceUrl,
  buildInvoiceWhatsAppMessage,
  type Order,
  type StoreSettings,
} from '../types/store';
import { InvoiceSheet, orderToInvoiceSheetData } from './InvoiceSheet';
import { ThermalReceipt } from './ThermalReceipt';

interface InvoiceModalProps {
  order: Order | null;
  settings: StoreSettings;
  autoTriggerWhatsApp: boolean;
  initialMode?: 'standard' | 'thermal';
  onClose: () => void;
}

export function InvoiceModal({
  order,
  settings,
  autoTriggerWhatsApp,
  initialMode = 'standard',
  onClose,
}: InvoiceModalProps) {
  const [mode, setMode] = useState<'standard' | 'thermal'>(initialMode);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const waLinkRef = useRef<HTMLAnchorElement | null>(null);
  const autoSentOrderIdRef = useRef<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, order?.id]);

  const invoiceUrl = order?.invoiceToken
    ? buildInvoiceUrl(order.invoiceToken, settings.receipt.qrBaseUrl || undefined)
    : '';
  const whatsappUrl = order
    ? buildCustomerInvoiceWhatsAppUrl(order, settings.storeName, invoiceUrl)
    : '';

  useEffect(() => {
    if (!order || !autoTriggerWhatsApp || !whatsappUrl) return;
    if (autoSentOrderIdRef.current === order.id) return;
    autoSentOrderIdRef.current = order.id;
    const timer = window.setTimeout(() => {
      waLinkRef.current?.click();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [order, autoTriggerWhatsApp, whatsappUrl]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  const sheetData = orderToInvoiceSheetData(
    order,
    settings.storeName,
    settings.whatsappNumber,
    settings.receipt
  );

  const handleCopyLink = () => {
    if (!invoiceUrl) return;
    navigator.clipboard
      ?.writeText(invoiceUrl)
      .then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2200);
      })
      .catch(() => undefined);
  };

  const handleCopyText = () => {
    const text = buildInvoiceWhatsAppMessage(order, settings.storeName, invoiceUrl);
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedText(true);
        window.setTimeout(() => setCopiedText(false), 2200);
      })
      .catch(() => undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-0 sm:p-6 print-only-sheet"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Factura ${order.invoiceNumber || order.orderNumber}`}
    >
      <div
        className="animate-modal-settle print-only-sheet w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-3xl bg-white sm:rounded-xl flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="no-print px-6 h-14 border-b border-[#E5E5E1] flex items-center justify-between gap-3 shrink-0 bg-[#F8F8F6]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#141414] truncate">
              Factura {order.invoiceNumber || order.orderNumber}
            </h2>
            {autoTriggerWhatsApp && whatsappUrl && (
              <p className="text-[11px] text-[#15693A]">
                Se intentó abrir WhatsApp automáticamente. Si fue bloqueado, pulsa el botón verde.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-[#EAEAE5] rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setMode('standard')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  mode === 'standard' ? 'bg-white text-[#141414] shadow-xs' : 'text-[#52524E]'
                }`}
              >
                PDF / Carta
              </button>
              <button
                type="button"
                onClick={() => setMode('thermal')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  mode === 'thermal' ? 'bg-white text-[#141414] shadow-xs' : 'text-[#52524E]'
                }`}
              >
                Tirilla ({settings.receipt.printerWidth})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar factura"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#52524E] hover:bg-[#EAEAE5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Content */}
        <div
          className={`flex-1 overflow-y-auto print-only-sheet ${
            mode === 'thermal' ? 'bg-[#0F172A] py-8 px-4' : 'bg-white'
          }`}
        >
          {mode === 'thermal' ? (
            <ThermalReceipt
              receipt={settings.receipt}
              data={{
                invoiceNumber: order.invoiceNumber || order.orderNumber,
                orderNumber: order.orderNumber,
                issuedAt: order.invoicedAt || order.createdAt,
                paymentMethod: order.paymentMethod,
                paymentStatus: order.paymentStatus,
                sellerName: order.sellerName,
                zoneName: order.zoneName,
                customerName: order.customerName,
                items: order.items,
                subtotal: order.subtotal,
                shippingCost: order.shippingCost,
                total: order.total,
                amountReceived: order.amountReceived,
                changeAmount: order.changeAmount,
                invoiceToken: order.invoiceToken,
              }}
            />
          ) : (
            <InvoiceSheet data={sheetData} />
          )}
        </div>

        {/* Action footer */}
        <div className="no-print px-6 py-4 border-t border-[#E5E5E1] bg-[#F8F8F6] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold border border-[#D4D4CE] bg-white text-[#141414] rounded-md hover:border-[#141414] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>

            {invoiceUrl && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium border border-[#D4D4CE] bg-white text-[#141414] rounded-md hover:border-[#141414] cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15693A]" />
                    <span className="text-[#15693A]">Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Copiar enlace</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyText}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium border border-[#D4D4CE] bg-white text-[#141414] rounded-md hover:border-[#141414] cursor-pointer"
            >
              {copiedText ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15693A]" />
                  <span className="text-[#15693A]">Resumen copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar mensaje</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {invoiceUrl && (
              <a
                href={invoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#52524E] hover:text-[#141414]"
              >
                <span>Abrir vista cliente</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {whatsappUrl && (
              <a
                ref={waLinkRef}
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#15693A] hover:bg-[#11552F] text-white rounded-md transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Enviar al cliente</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
