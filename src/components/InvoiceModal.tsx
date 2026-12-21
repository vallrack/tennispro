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
  const backdropMouseDownRef = useRef(false);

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
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Factura ${order.invoiceNumber || order.orderNumber}`}
    >
      <div
        className="animate-modal-settle print-only-sheet w-full h-dvh sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl bg-[#12110F] border border-[#2A241A] sm:rounded-xl flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="no-print px-4 sm:px-6 min-h-14 py-2 sm:py-0 border-b border-[#2A241A] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 bg-[#0D0C0A]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#F5EFE4] truncate">
              Factura {order.invoiceNumber || order.orderNumber}
            </h2>
            {autoTriggerWhatsApp && whatsappUrl && (
              <p className="text-[11px] text-[#5FD195]">
                Se intentó abrir WhatsApp automáticamente. Si fue bloqueado, pulsa el botón verde.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-[#181612] border border-[#2A241A] rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setMode('standard')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors ${
                  mode === 'standard'
                    ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                    : 'text-[#B0A695] hover:text-[#E5B865]'
                }`}
              >
                PDF / Carta
              </button>
              <button
                type="button"
                onClick={() => setMode('thermal')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors ${
                  mode === 'thermal'
                    ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                    : 'text-[#B0A695] hover:text-[#E5B865]'
                }`}
              >
                Tirilla ({settings.receipt.printerWidth})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar factura"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#B0A695] hover:text-[#E5B865] hover:bg-[#181612] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Content */}
        <div
          className={`flex-1 overflow-y-auto overflow-x-auto print-only-sheet ${
            mode === 'thermal' ? 'bg-[#12110F] py-6 sm:py-8 px-3 sm:px-4' : 'bg-white'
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
        <div className="no-print px-6 py-4 border-t border-[#2A241A] bg-[#0D0C0A] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold border border-[#3A3122] bg-[#181612] text-[#F5EFE4] rounded-md hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>

            {invoiceUrl && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium border border-[#3A3122] bg-[#181612] text-[#F5EFE4] rounded-md hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#5FD195]" />
                    <span className="text-[#5FD195]">Enlace copiado</span>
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
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium border border-[#3A3122] bg-[#181612] text-[#F5EFE4] rounded-md hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors cursor-pointer"
            >
              {copiedText ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#5FD195]" />
                  <span className="text-[#5FD195]">Resumen copiado</span>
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
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#B0A695] hover:text-[#E5B865]"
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
