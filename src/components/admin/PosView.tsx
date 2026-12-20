import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  formatCOP,
  getPrimaryImage,
  type CashShift,
  type Category,
  type CreditAccount,
  type CreditTransaction,
  type Order,
  type PaymentMethod,
  type Product,
  type StoreZone,
} from '../../types/store';
import { SafeImage } from '../SafeImage';

interface PosCartLine {
  productId: string;
  name: string;
  brand: string;
  size: string;
  quantity: number;
  unitPrice: number;
  maxStock: number;
}

interface PosViewProps {
  token: string;
  products: Product[];
  categories: Category[];
  zones: StoreZone[];
  creditAccounts: CreditAccount[];
  activeShift: CashShift | null;
  onSaleCompleted: (
    order: Order,
    creditAccount?: CreditAccount,
    creditTx?: CreditTransaction
  ) => void;
  onOpenCashTab: () => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

const POS_METHODS: PaymentMethod[] = ['efectivo', 'nequi', 'transferencia', 'contraentrega', 'fiado'];

export function PosView({
  token,
  products,
  categories,
  zones,
  creditAccounts,
  activeShift,
  onSaleCompleted,
  onOpenCashTab,
  onSessionExpired,
  onNotify,
}: PosViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todas');
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [customerName, setCustomerName] = useState('Cliente Mostrador');
  const [customerPhone, setCustomerPhone] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [amountReceived, setAmountReceived] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCat !== 'Todas' && p.category !== selectedCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCat]);

  const activeZones = useMemo(() => zones.filter((z) => z.active), [zones]);
  const activeCreditAccounts = useMemo(
    () => creditAccounts.filter((a) => a.active),
    [creditAccounts]
  );

  const total = useMemo(
    () => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0),
    [cart]
  );
  const receivedNum = Number(amountReceived) || 0;
  const change =
    paymentMethod === 'efectivo' && amountReceived !== ''
      ? Math.max(0, receivedNum - total)
      : 0;

  const getProductSize = (p: Product): string => {
    const picked = selectedSizes[p.id];
    if (picked && p.sizes.some((s) => s.size === picked && s.active && s.stock > 0)) {
      return picked;
    }
    return p.sizes.find((s) => s.active && s.stock > 0)?.size || '';
  };

  const addToPosCart = (p: Product) => {
    const size = getProductSize(p);
    if (!size) {
      onNotify(`${p.name} no tiene tallas con stock disponible.`);
      return;
    }
    const szObj = p.sizes.find((s) => s.size === size);
    const maxStock = szObj?.stock ?? 0;
    if (maxStock <= 0) return;

    setError('');
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.productId === p.id && l.size === size);
      if (idx !== -1) {
        const current = prev[idx];
        if (current.quantity >= maxStock) {
          onNotify(`Solo hay ${maxStock} en stock para ${p.name} T${size}.`);
          return prev;
        }
        return prev.map((l, i) =>
          i === idx ? { ...l, quantity: l.quantity + 1, maxStock, unitPrice: p.price } : l
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          brand: p.brand,
          size,
          quantity: 1,
          unitPrice: p.price,
          maxStock,
        },
      ];
    });
  };

  const updateLineQty = (productId: string, size: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.productId !== productId || l.size !== size) return l;
          const next = l.quantity + delta;
          if (next <= 0) return null;
          return { ...l, quantity: Math.min(next, l.maxStock) };
        })
        .filter((x): x is PosCartLine => x !== null)
    );
  };

  const handleCharge = async () => {
    setError('');
    if (cart.length === 0) {
      setError('Agrega al menos un producto antes de facturar.');
      return;
    }
    if (paymentMethod === 'fiado' && !creditAccountId) {
      setError('Selecciona la cuenta de fiado del cliente.');
      return;
    }
    if (paymentMethod === 'efectivo' && amountReceived !== '' && receivedNum < total) {
      setError('El efectivo recibido es menor al total de la venta.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/pos/sale', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          customerName: customerName.trim() || 'Cliente Mostrador',
          customerPhone: customerPhone.trim(),
          zoneId: zoneId || null,
          paymentMethod,
          amountReceived:
            paymentMethod === 'efectivo' && amountReceived !== '' ? receivedNum : null,
          creditAccountId: paymentMethod === 'fiado' ? creditAccountId : null,
          notes: notes.trim(),
          items: cart.map((l) => ({
            productId: l.productId,
            size: l.size,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
          })),
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.order) {
        setError(data.error || 'No se pudo completar la venta.');
        return;
      }
      setCart([]);
      setAmountReceived('');
      setNotes('');
      setCustomerName('Cliente Mostrador');
      setCustomerPhone('');
      onSaleCompleted(
        data.order as Order,
        data.updatedCreditAccount as CreditAccount | undefined,
        data.creditTransaction as CreditTransaction | undefined
      );
    } catch {
      setError('Error de conexión al procesar la venta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#E5B865]">Caja POS</h2>
          <p className="text-xs text-[#B0A695]">
            Venta rápida presencial con descuento automático de talla, tirilla térmica y validación QR
          </p>
        </div>
        {!activeShift ? (
          <button
            type="button"
            onClick={onOpenCashTab}
            className="h-9 px-3.5 rounded-lg border border-[#D4A24C]/45 bg-[#D4A24C]/12 text-[#F0CA7D] text-xs font-semibold hover:bg-[#D4A24C]/20 cursor-pointer"
          >
            Sin turno abierto — Abrir caja
          </button>
        ) : (
          <span className="px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-medium">
            Turno abierto · Base {formatCOP(activeShift.openingAmount)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Product catalog grid */}
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#B0A695] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tenis por nombre, marca o categoría..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-[#12110F] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-lg overflow-x-auto max-w-full">
              {['Todas', ...categories.map((c) => c.name)].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    selectedCat === cat
                      ? 'bg-[#D4A24C] text-[#090908] font-semibold'
                      : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-14 text-center text-sm text-[#B0A695]">
              No hay productos disponibles para vender en esta vista.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProducts.map((p) => {
                const chosenSize = getProductSize(p);
                const availSizes = p.sizes.filter((s) => s.active && s.stock > 0);
                return (
                  <div
                    key={p.id}
                    className="bg-[#12110F] border border-[#2A241A] rounded-xl p-3 flex flex-col gap-2.5 hover:border-[#3A3122] transition-colors"
                  >
                    <div className="flex gap-3">
                      <div className="w-16 h-14 rounded-lg overflow-hidden bg-[#181612] shrink-0">
                        <SafeImage
                          src={getPrimaryImage(p)}
                          alt={p.name}
                          className="w-full h-full object-cover"
                          containerClassName="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#F5EFE4] truncate">{p.name}</p>
                        <p className="text-[11px] text-[#B0A695] truncate">
                          {p.brand} · {p.category}
                        </p>
                        <p className="mt-1 text-sm font-bold text-[#E5B865] tabular-nums">
                          {formatCOP(p.price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {availSizes.length === 0 ? (
                        <span className="text-[11px] text-rose-400 font-medium">Sin stock</span>
                      ) : (
                        availSizes.map((s) => (
                          <button
                            key={s.size}
                            type="button"
                            onClick={() =>
                              setSelectedSizes((prev) => ({ ...prev, [p.id]: s.size }))
                            }
                            className={`px-2 py-0.5 text-[11px] rounded border tabular-nums cursor-pointer ${
                              chosenSize === s.size
                                ? 'bg-[#D4A24C] text-[#090908] border-[#D4A24C] font-bold'
                                : 'border-[#3A3122] text-[#C8BFA9] hover:border-[#D4A24C]/65'
                            }`}
                          >
                            {s.size} <span className="opacity-70">({s.stock})</span>
                          </button>
                        ))
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={availSizes.length === 0}
                      onClick={() => addToPosCart(p)}
                      className="mt-auto h-8 rounded-lg bg-[#181612] hover:bg-[#D4A24C] hover:text-[#090908] text-[#EAE1D2] text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      {availSizes.length === 0 ? 'Agotado' : `+ Agregar talla ${chosenSize}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cart & Checkout panel */}
        <div className="xl:col-span-4 bg-[#12110F] border border-[#2A241A] rounded-xl p-4 flex flex-col gap-4 h-fit">
          <div className="flex items-center justify-between border-b border-[#2A241A] pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EFE4]">
              <ShoppingCart className="w-4 h-4 text-[#E5B865]" />
              <span>Ticket actual ({cart.reduce((s, l) => s + l.quantity, 0)})</span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] text-rose-400 hover:underline cursor-pointer"
              >
                Vaciar
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8A7F6E]">
              Selecciona tenis y talla para armar la venta.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {cart.map((line) => (
                <div
                  key={`${line.productId}-${line.size}`}
                  className="p-2.5 rounded-lg bg-[#181612]/80 border border-[#2A241A] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F5EFE4] truncate">{line.name}</p>
                      <p className="text-[11px] text-[#B0A695]">
                        Talla {line.size} · {formatCOP(line.unitPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateLineQty(line.productId, line.size, -line.quantity)}
                      className="text-[#8A7F6E] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center border border-[#3A3122] rounded bg-[#090908] h-7">
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.productId, line.size, -1)}
                        className="w-6 h-full flex items-center justify-center text-[#EAE1D2] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-7 text-center text-xs font-mono tabular-nums text-white">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.productId, line.size, 1)}
                        className="w-6 h-full flex items-center justify-center text-[#EAE1D2] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-[#E5B865] font-mono tabular-nums">
                      {formatCOP(line.unitPrice * line.quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Customer & Zone */}
          <div className="space-y-2.5 pt-3 border-t border-[#2A241A]">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Cliente"
                className="h-9 px-2.5 text-xs bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E]"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="WhatsApp (opc.)"
                className="h-9 px-2.5 text-xs font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E]"
              />
            </div>

            {activeZones.length > 0 && (
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              >
                <option value="">Sede / Zona (opcional)</option>
                {activeZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            )}

            <div>
              <p className="text-[11px] font-medium text-[#B0A695] mb-1.5">Método de pago</p>
              <div className="grid grid-cols-3 gap-1.5">
                {POS_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m);
                      setError('');
                    }}
                    className={`h-8 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      paymentMethod === m
                        ? 'bg-[#D4A24C] text-[#090908] border-[#D4A24C]'
                        : 'bg-[#0D0C0A] text-[#C8BFA9] border-[#3A3122] hover:border-[#D4A24C]/65'
                    }`}
                  >
                    {PAYMENT_METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'efectivo' && (
              <div className="grid grid-cols-2 gap-2 items-center">
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  placeholder="Recibido ($)"
                  className="h-9 px-2.5 text-xs font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
                <div className="text-right text-xs">
                  <span className="text-[#B0A695] block text-[10px]">Cambio</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatCOP(change)}
                  </span>
                </div>
              </div>
            )}

            {paymentMethod === 'fiado' && (
              <select
                value={creditAccountId}
                onChange={(e) => setCreditAccountId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              >
                <option value="">Selecciona cliente con cuenta fiado...</option>
                {activeCreditAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.customerName} (Saldo: {formatCOP(acc.balance)})
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota interna (opcional)"
              className="w-full h-9 px-2.5 text-xs bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E]"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-3 border-t border-[#2A241A] space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-[#B0A695]">Total a cobrar</span>
              <span className="text-2xl font-bold text-[#E5B865] font-mono tabular-nums">
                {formatCOP(total)}
              </span>
            </div>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => void handleCharge()}
              className="w-full h-11 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-sm disabled:opacity-50 cursor-pointer transition-colors"
            >
              {submitting ? 'Facturando...' : 'Cobrar y Emitir Factura'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
