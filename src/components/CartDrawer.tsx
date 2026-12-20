import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildOrderWhatsAppMessage,
  buildStoreWhatsAppUrl,
  formatCOP,
  formatWhatsAppDisplay,
  isValidWhatsAppNumber,
  type CartItem,
  type CartValidationIssue,
  type Order,
  type Product,
  type StoreSettings,
} from '../types/store';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  settings: StoreSettings;
  notices: string[];
  onDismissNotices: () => void;
  onClose: () => void;
  onUpdateQty: (productId: string, size: string, delta: number, color?: string) => void;
  onRemoveItem: (productId: string, size: string, color?: string) => void;
  onClearCart: () => void;
  onApplyValidationIssues: (issues: CartValidationIssue[]) => void;
}

type DrawerStep = 'cart' | 'checkout' | 'success';

export function CartDrawer({
  open,
  items,
  products,
  settings,
  notices,
  onDismissNotices,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onApplyValidationIssues,
}: CartDrawerProps) {
  const [step, setStep] = useState<DrawerStep>('cart');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryType, setDeliveryType] = useState<'domicilio' | 'recoger'>('domicilio');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'transferencia' | 'contraentrega'>(
    'contraentrega'
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const backdropMouseDownRef = useRef(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState('');
  const [targetWhatsApp, setTargetWhatsApp] = useState('');
  const [copiedMessage, setCopiedMessage] = useState(false);
  const waLinkRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!open && step === 'success') {
      setStep('cart');
      setConfirmedOrder(null);
      setWhatsappUrl('');
      setTargetWhatsApp('');
      setCopiedMessage(false);
    }
    if (open && items.length === 0 && step === 'checkout') {
      setStep('cart');
    }
  }, [open, items.length, step]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shippingCost =
    items.length === 0 ||
    deliveryType === 'recoger' ||
    subtotal >= settings.freeShippingThreshold
      ? 0
      : settings.shippingFee;
  const total = subtotal + shippingCost;
  const missingForFreeShipping = Math.max(0, settings.freeShippingThreshold - subtotal);

  const getAvailableStock = (productId: string, size: string): number => {
    const product = products.find((p) => p.id === productId);
    if (!product || !product.active) return 0;
    const s = product.sizes.find((sz) => sz.size === size);
    return s && s.active ? s.stock : 0;
  };

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (customerName.trim().length < 2) {
      setFormError('Por favor ingresa tu nombre completo.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 7) {
      setFormError('Por favor ingresa un número de celular válido.');
      return;
    }
    if (deliveryType === 'domicilio' && (!city.trim() || !address.trim())) {
      setFormError('Por favor ingresa tu ciudad y dirección de entrega.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryType,
          city: deliveryType === 'domicilio' ? city.trim() : 'Tienda física',
          address: deliveryType === 'domicilio' ? address.trim() : 'Recoger en tienda',
          paymentMethod,
          notes: notes.trim(),
          items: items.map((item) => ({
            productId: item.productId,
            size: item.size,
            ...(item.color ? { color: item.color } : {}),
            quantity: item.quantity,
            unitPrice: item.unitPrice,
          })),
        }),
      });

      const data = await response.json();

      if (response.status === 409 && Array.isArray(data.issues)) {
        onApplyValidationIssues(data.issues as CartValidationIssue[]);
        setStep('cart');
        setFormError(
          'Actualizamos tu carrito porque cambió el precio o la disponibilidad de un modelo. Revisa antes de confirmar.'
        );
        return;
      }

      if (!response.ok || !data.order) {
        setFormError(data.error || 'No se pudo registrar el pedido. Intenta nuevamente.');
        return;
      }

      const order = data.order as Order;
      const storePhone = String(data.storeWhatsAppNumber || settings.whatsappNumber);
      const wa = buildStoreWhatsAppUrl(order, storePhone, settings.storeName);

      setConfirmedOrder(order);
      setTargetWhatsApp(storePhone);
      setWhatsappUrl(wa);
      setCopiedMessage(false);
      onClearCart();
      setStep('success');
      setNotes('');

      if (wa) {
        setTimeout(() => {
          waLinkRef.current?.click();
        }, 250);
      }
    } catch {
      setFormError('Error de conexión al registrar tu pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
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
      aria-label="Bolsa de compras"
    >
      <div
        className="animate-panel-right w-full max-w-md h-full bg-[#12110F] border-l border-[#2A241A] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 h-16 border-b border-[#2A241A] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => {
                  setStep('cart');
                  setFormError('');
                }}
                aria-label="Volver al carrito"
                className="p-1.5 -ml-1.5 text-[#B0A695] hover:text-[#E5B865] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-lg font-semibold text-[#F5EFE4]">
              {step === 'cart'
                ? 'Tu bolsa'
                : step === 'checkout'
                  ? 'Datos del pedido'
                  : 'Pedido registrado'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bolsa"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B0A695] hover:text-[#E5B865] hover:bg-[#181612] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Real-time notices */}
        {notices.length > 0 && step !== 'success' && (
          <div className="px-6 py-3 bg-[#241C0E] border-b border-[#D4A24C]/35 text-xs text-[#E5B865]">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                {notices.map((msg, i) => (
                  <p key={i} className="flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{msg}</span>
                  </p>
                ))}
              </div>
              <button
                type="button"
                onClick={onDismissNotices}
                className="text-[#F5EFE4] hover:underline shrink-0 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-16">
                  <ShoppingBag className="w-10 h-10 text-[#D4A24C]/45 stroke-[1.5]" />
                  <p className="mt-4 text-base font-semibold text-[#F5EFE4]">
                    Tu bolsa está vacía
                  </p>
                  <p className="mt-1 text-sm text-[#B0A695] max-w-xs">
                    Selecciona un par y tu talla en el catálogo para iniciar tu pedido por
                    WhatsApp.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="gold-action mt-6 px-5 py-2.5 text-xs font-semibold rounded-md cursor-pointer"
                  >
                    Ver tenis disponibles
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#2A241A]">
                  {missingForFreeShipping > 0 && (
                    <p className="pb-4 text-xs text-[#B0A695] tabular-nums">
                      Agrega{' '}
                      <span className="text-[#E5B865] font-medium">
                        {formatCOP(missingForFreeShipping)}
                      </span>{' '}
                      más para envío gratis a domicilio.
                    </p>
                  )}
                  {items.map((item) => {
                    const maxStock = getAvailableStock(item.productId, item.size);
                    return (
                      <div
                        key={`${item.productId}-${item.size}-${item.color || ''}`}
                        className="py-4 flex gap-4 first:pt-0"
                      >
                        <div className="w-20 h-20 rounded-md overflow-hidden bg-[#181612] border border-[#2A241A] shrink-0">
                          <SafeImage
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            containerClassName="w-full h-full"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs text-[#B0A695]">
                                {item.brand} · Talla {item.size}
                                {item.color ? ` · ${item.color}` : ''}
                              </p>
                              <h3 className="text-sm font-semibold text-[#F5EFE4] truncate">
                                {item.name}
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.productId, item.size, item.color)}
                              aria-label={`Eliminar ${item.name}`}
                              className="text-[#8A7F6E] hover:text-[#E07A70] p-1 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="mt-3 flex items-center justify-between">
                            <div className="inline-flex items-center border border-[#332B1E] rounded bg-[#181612] h-8">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.productId, item.size, -1, item.color)}
                                aria-label="Disminuir cantidad"
                                className="w-7 h-full flex items-center justify-center text-[#F5EFE4] cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-semibold tabular-nums text-[#F5EFE4]">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={item.quantity >= maxStock}
                                onClick={() => onUpdateQty(item.productId, item.size, 1, item.color)}
                                aria-label="Aumentar cantidad"
                                className="w-7 h-full flex items-center justify-center text-[#F5EFE4] disabled:text-[#5F574A] cursor-pointer disabled:cursor-not-allowed"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span className="text-sm font-semibold text-[#E5B865] tabular-nums">
                              {formatCOP(item.unitPrice * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-md bg-[#2A1412] border border-[#8C2D25]/60 text-xs text-[#F2B5AE] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label htmlFor="co-name" className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                  Nombre completo
                </label>
                <input
                  id="co-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ej. Camila Herrera"
                  className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
                />
              </div>

              <div>
                <label htmlFor="co-phone" className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                  Número de celular (WhatsApp)
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Ej. 300 456 7890"
                  className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C] tabular-nums"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#D6CBB8] mb-1.5">Entrega</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#090908] border border-[#2A241A] rounded-md">
                  <button
                    type="button"
                    onClick={() => setDeliveryType('domicilio')}
                    className={`h-9 text-xs font-medium rounded transition-colors cursor-pointer ${
                      deliveryType === 'domicilio'
                        ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                        : 'text-[#B0A695] hover:text-[#F5EFE4]'
                    }`}
                  >
                    Envío a domicilio
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryType('recoger')}
                    className={`h-9 text-xs font-medium rounded transition-colors cursor-pointer ${
                      deliveryType === 'recoger'
                        ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                        : 'text-[#B0A695] hover:text-[#F5EFE4]'
                    }`}
                  >
                    Recoger en tienda
                  </button>
                </div>
              </div>

              {deliveryType === 'domicilio' && (
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label htmlFor="co-city" className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                      Ciudad
                    </label>
                    <input
                      id="co-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ej. Medellín, Bogotá, Cali"
                      className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-address" className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                      Dirección de entrega
                    </label>
                    <input
                      id="co-address"
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Calle, barrio, apartamento o referencia"
                      className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
                    />
                  </div>
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-[#D6CBB8] mb-1.5">Método de pago</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#090908] border border-[#2A241A] rounded-md">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('contraentrega')}
                    className={`h-9 text-xs font-medium rounded transition-colors cursor-pointer ${
                      paymentMethod === 'contraentrega'
                        ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                        : 'text-[#B0A695] hover:text-[#F5EFE4]'
                    }`}
                  >
                    Contraentrega
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transferencia')}
                    className={`h-9 text-xs font-medium rounded transition-colors cursor-pointer ${
                      paymentMethod === 'transferencia'
                        ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                        : 'text-[#B0A695] hover:text-[#F5EFE4]'
                    }`}
                  >
                    Transferencia
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="co-notes" className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                  Notas adicionales (opcional)
                </label>
                <textarea
                  id="co-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Horario preferido de entrega o indicaciones"
                  className="w-full p-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C] resize-none"
                />
              </div>

              <div className="pt-3 border-t border-[#2A241A] text-xs text-[#B0A695]">
                {isValidWhatsAppNumber(settings.whatsappNumber) ? (
                  <>
                    No necesitas crear cuenta ni iniciar sesión. Al presionar «Hacer pedido»
                    registramos tu orden con número único y la vinculamos directo al WhatsApp{' '}
                    <span className="font-mono text-[#E5B865]">
                      {formatWhatsAppDisplay(settings.whatsappNumber)}
                    </span>
                    .
                  </>
                ) : (
                  <>
                    No necesitas crear cuenta ni iniciar sesión. Al presionar «Hacer pedido»
                    registramos tu orden con número único para que puedas copiar y compartir el
                    resumen con la tienda.
                  </>
                )}
              </div>
            </form>
          )}

          {step === 'success' && confirmedOrder && (
            <div className="py-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-[#5FD195] shrink-0" />
                <div>
                  <p className="text-xs font-mono text-[#D4A24C]">
                    {confirmedOrder.orderNumber} · Pendiente
                  </p>
                  <h3 className="text-xl font-semibold text-[#F5EFE4] mt-0.5">
                    Pedido guardado con éxito
                  </h3>
                  <p className="mt-1 text-sm text-[#B0A695]">
                    Gracias, {confirmedOrder.customerName}. Ya puedes enviar el resumen por
                    WhatsApp para confirmar tu entrega.
                  </p>
                </div>
              </div>

              <div className="border-t border-b border-[#2A241A] py-4 space-y-2 text-sm">
                {confirmedOrder.items.map((item, idx) => (
                  <div
                    key={`${item.productId}-${item.size}-${idx}`}
                    className="flex justify-between gap-3"
                  >
                    <span className="text-[#D6CBB8]">
                      {item.name} (T{item.size}{item.color ? ` · ${item.color}` : ''}) ×{item.quantity}
                    </span>
                    <span className="font-medium tabular-nums shrink-0 text-[#F5EFE4]">
                      {formatCOP(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="pt-2 mt-2 border-t border-[#2A241A] flex justify-between font-semibold text-[#E5B865] tabular-nums">
                  <span>Total a pagar</span>
                  <span>{formatCOP(confirmedOrder.total)}</span>
                </div>
              </div>

              {whatsappUrl ? (
                <a
                  ref={waLinkRef}
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 px-5 bg-[#15693A] hover:bg-[#198047] text-white rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar pedido por WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              ) : (
                <div className="p-3 rounded-md bg-[#241C0E] border border-[#D4A24C]/40 text-xs text-[#E5B865]">
                  La tienda aún no ha configurado su número de WhatsApp. Tu pedido ya quedó
                  guardado y puedes copiar el resumen aquí abajo.
                </div>
              )}

              <div className="flex flex-col items-center gap-2 text-center">
                {whatsappUrl && targetWhatsApp && (
                  <p className="text-xs text-[#B0A695]">
                    Destino:{' '}
                    <span className="font-mono text-[#E5B865]">
                      {formatWhatsAppDisplay(targetWhatsApp)}
                    </span>
                    . Si no se abrió automáticamente, pulsa el botón verde.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const text = buildOrderWhatsAppMessage(confirmedOrder, settings.storeName);
                    navigator.clipboard
                      ?.writeText(text)
                      .then(() => {
                        setCopiedMessage(true);
                        window.setTimeout(() => setCopiedMessage(false), 2500);
                      })
                      .catch(() => undefined);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B0A695] hover:text-[#E5B865] cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#5FD195]" />
                      <span className="text-[#5FD195]">Mensaje copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar mensaje del pedido</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 border border-[#332B1E] text-[#F5EFE4] rounded-md text-xs font-semibold hover:border-[#D4A24C] hover:text-[#E5B865] cursor-pointer"
              >
                Seguir viendo el catálogo
              </button>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {step !== 'success' && items.length > 0 && (
          <div className="px-6 py-5 border-t border-[#2A241A] bg-[#090908] shrink-0 space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#B0A695] tabular-nums">
                <span>Subtotal</span>
                <span>{formatCOP(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#B0A695] tabular-nums">
                <span>Envío</span>
                <span>{shippingCost === 0 ? 'Gratis' : formatCOP(shippingCost)}</span>
              </div>
              <div className="pt-2 border-t border-[#2A241A] flex justify-between text-base font-semibold text-[#E5B865] tabular-nums">
                <span>Total</span>
                <span>{formatCOP(total)}</span>
              </div>
            </div>

            {step === 'cart' ? (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setStep('checkout');
                }}
                className="gold-action w-full h-11 rounded-md text-sm font-semibold transition-colors cursor-pointer"
              >
                Continuar al pedido
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="w-full h-11 bg-[#15693A] text-white rounded-md text-sm font-semibold hover:bg-[#198047] disabled:opacity-60 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{submitting ? 'Registrando pedido...' : 'Hacer pedido'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
