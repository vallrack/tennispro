import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Shield,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { downloadExcelReport } from '../../lib/exportExcel';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  formatCOP,
  formatDateTimeCO,
  getTotalAvailableStock,
  type AuditLogEntry,
  type CashExpense,
  type CashShift,
  type Order,
  type PaymentMethod,
  type Product,
  type StoreSettings,
} from '../../types/store';

type DateRangeId = 'turno' | 'hoy' | 'semana' | 'mes' | 'mes_ant' | '6meses' | 'anio' | 'todo' | 'custom';
type ReportSubTab = 'summary' | 'sellers' | 'shifts' | 'invoices' | 'voided' | 'audit';
type Granularity = 'turno' | 'dia' | 'semana' | 'mes' | 'meses' | 'anio' | 'anios';
type ChartType = 'bar' | 'line';
type TopMetric = 'revenue' | 'units';

interface ReportsViewProps {
  orders: Order[];
  products: Product[];
  shifts: CashShift[];
  activeShift: CashShift | null;
  expenses: CashExpense[];
  auditLogs: AuditLogEntry[];
  settings: StoreSettings;
  canViewSellers: boolean;
  onOpenInvoice: (order: Order, mode?: 'standard' | 'thermal') => void;
  onOpenReceiptsTab: () => void;
  onRefresh: () => void;
}

const RANGE_PILLS: { id: DateRangeId; label: string }[] = [
  { id: 'turno', label: 'Turno Actual' },
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'mes', label: 'Este mes' },
  { id: 'mes_ant', label: 'Mes anterior' },
  { id: '6meses', label: 'Últimos 6 meses' },
  { id: 'anio', label: 'Este año' },
  { id: 'todo', label: 'Todos los años' },
  { id: 'custom', label: 'Personalizado' },
];

const PAYMENT_COLORS: Record<PaymentMethod, string> = {
  nequi: '#E5B865',
  efectivo: '#10B981',
  transferencia: '#C8A96B',
  contraentrega: '#D4A24C',
  fiado: '#F43F5E',
};

function fmtCompact(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${Math.round(v / 1_000)}k`;
  return `$${Math.round(v)}`;
}

export function ReportsView({
  orders,
  products,
  shifts,
  activeShift,
  expenses,
  auditLogs,
  settings,
  canViewSellers,
  onOpenInvoice,
  onOpenReceiptsTab,
  onRefresh,
}: ReportsViewProps) {
  const [range, setRange] = useState<DateRangeId>('turno');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [subTab, setSubTab] = useState<ReportSubTab>('summary');
  const [granularity, setGranularity] = useState<Granularity>('turno');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [topMetric, setTopMetric] = useState<TopMetric>('revenue');

  const dateBounds = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let from = 0;
    let to = Infinity;
    let label = 'Todos los años';

    if (range === 'turno') {
      if (activeShift) {
        from = new Date(activeShift.openedAt).getTime();
        label = `Turno abierto desde ${formatDateTimeCO(activeShift.openedAt)}`;
      } else {
        from = startOfToday;
        label = 'Sin turno abierto (mostrando hoy)';
      }
    } else if (range === 'hoy') {
      from = startOfToday;
      label = 'Hoy';
    } else if (range === 'semana') {
      const d = new Date(startOfToday);
      const day = d.getDay() || 7;
      d.setDate(d.getDate() - (day - 1));
      from = d.getTime();
      label = 'Esta semana';
    } else if (range === 'mes') {
      from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      label = 'Este mes';
    } else if (range === 'mes_ant') {
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
      to = new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1;
      label = 'Mes anterior';
    } else if (range === '6meses') {
      from = new Date(now.getFullYear(), now.getMonth() - 5, 1).getTime();
      label = 'Últimos 6 meses';
    } else if (range === 'anio') {
      from = new Date(now.getFullYear(), 0, 1).getTime();
      label = 'Este año';
    } else if (range === 'custom') {
      from = customFrom ? new Date(`${customFrom}T00:00:00`).getTime() : 0;
      to = customTo ? new Date(`${customTo}T23:59:59`).getTime() : Infinity;
      label = 'Personalizado';
    }
    return { from, to, label };
  }, [range, activeShift, customFrom, customTo]);

  const scopedOrders = useMemo(
    () =>
      orders.filter((o) => {
        const ts = new Date(o.createdAt).getTime();
        return ts >= dateBounds.from && ts <= dateBounds.to;
      }),
    [orders, dateBounds]
  );

  const scopedExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        const ts = new Date(e.createdAt).getTime();
        return ts >= dateBounds.from && ts <= dateBounds.to;
      }),
    [expenses, dateBounds]
  );

  const validOrders = useMemo(() => scopedOrders.filter((o) => o.status !== 'Cancelado'), [scopedOrders]);
  const voidedOrders = useMemo(() => scopedOrders.filter((o) => o.status === 'Cancelado'), [scopedOrders]);
  const invoicedOrders = useMemo(() => scopedOrders.filter((o) => Boolean(o.invoiceNumber)), [scopedOrders]);

  const kpis = useMemo(() => {
    const totalSales = validOrders.reduce((s, o) => s + o.total, 0);
    const totalCost = validOrders.reduce((s, o) => s + (o.costTotal || 0), 0);
    const grossProfit = totalSales - totalCost;
    const totalExpenses = scopedExpenses.reduce((s, e) => s + e.amount, 0);
    const netCash = totalSales - totalExpenses;
    return {
      count: validOrders.length,
      totalSales,
      totalCost,
      grossProfit,
      totalExpenses,
      netCash,
    };
  }, [validOrders, scopedExpenses]);

  // Series chart data
  const chartSeries = useMemo(() => {
    const map = new Map<string, { label: string; value: number; count: number; order: number }>();
    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      let key = '';
      let label = '';
      let orderKey = d.getTime();
      if (granularity === 'turno') {
        const h = String(d.getHours()).padStart(2, '0');
        key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${h}`;
        label = `${h}:00`;
        orderKey = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime();
      } else if (granularity === 'dia' || granularity === 'semana') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        label = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' }).format(d);
        orderKey = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      } else if (granularity === 'mes' || granularity === 'meses') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        label = new Intl.DateTimeFormat('es-CO', { month: 'short', year: '2-digit' }).format(d);
        orderKey = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
      } else {
        key = String(d.getFullYear());
        label = String(d.getFullYear());
        orderKey = new Date(d.getFullYear(), 0, 1).getTime();
      }
      const prev = map.get(key) ?? { label, value: 0, count: 0, order: orderKey };
      prev.value += o.total;
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  }, [validOrders, granularity]);

  const maxChartValue = useMemo(() => Math.max(...chartSeries.map((c) => c.value), 0), [chartSeries]);
  const peakPoint = useMemo(() => {
    if (chartSeries.length === 0) return null;
    return chartSeries.reduce((best, cur) => (cur.value > best.value ? cur : best), chartSeries[0]);
  }, [chartSeries]);

  // Payment methods donut
  const paymentBreakdown = useMemo(() => {
    const totals = new Map<PaymentMethod, number>();
    for (const o of validOrders) {
      totals.set(o.paymentMethod, (totals.get(o.paymentMethod) ?? 0) + o.total);
    }
    const grand = kpis.totalSales;
    return PAYMENT_METHODS.map((m) => {
      const value = totals.get(m) ?? 0;
      return {
        method: m,
        label: PAYMENT_METHOD_LABELS[m],
        color: PAYMENT_COLORS[m],
        value,
        pct: grand > 0 ? (value / grand) * 100 : 0,
      };
    }).filter((x) => x.value > 0);
  }, [validOrders, kpis.totalSales]);

  // Top 10 selling products
  const top10Products = useMemo(() => {
    const map = new Map<string, { id: string; name: string; revenue: number; units: number }>();
    for (const o of validOrders) {
      for (const item of o.items) {
        const entry = map.get(item.productId) ?? { id: item.productId, name: item.name, revenue: 0, units: 0 };
        entry.revenue += item.unitPrice * item.quantity;
        entry.units += item.quantity;
        map.set(item.productId, entry);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => (topMetric === 'revenue' ? b.revenue - a.revenue : b.units - a.units))
      .slice(0, 10);
  }, [validOrders, topMetric]);

  const maxTopVal = Math.max(
    ...top10Products.map((p) => (topMetric === 'revenue' ? p.revenue : p.units)),
    0
  );

  // Low stock alerts using product.minStock
  const lowStockAlerts = useMemo(
    () =>
      products
        .map((p) => ({ product: p, stock: getTotalAvailableStock(p), min: p.minStock ?? 2 }))
        .filter((x) => x.stock <= x.min)
        .sort((a, b) => a.stock - b.stock),
    [products]
  );

  // Sellers breakdown
  const sellerStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const o of validOrders) {
      const name = o.sellerName || (o.source === 'online' ? 'Tienda Online' : 'Caja');
      const entry = map.get(name) ?? { name, count: 0, total: 0 };
      entry.count += 1;
      entry.total += o.total;
      map.set(name, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [validOrders]);

  // Donut SVG geometry
  const radius = 50;
  const circ = 2 * Math.PI * radius;
  let donutOffset = 0;
  const donutSegs = paymentBreakdown.map((seg) => {
    const len = (seg.pct / 100) * circ;
    const out = { ...seg, dash: `${len} ${circ}`, offset: -donutOffset };
    donutOffset += len;
    return out;
  });

  // Chart dimensions
  const W = 580;
  const H = 220;
  const pL = 52;
  const pR = 16;
  const pT = 18;
  const pB = 34;
  const plotW = W - pL - pR;
  const plotH = H - pT - pB;

  return (
    <div className="space-y-5">
      {/* Header matching screenshot 2 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#E5B865] inline-flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            <span>Reportes, Ventas y Anulaciones</span>
          </h2>
          <p className="text-xs text-[#B0A695] mt-0.5">
            Total de ventas, facturas, pedidos anulados y auditoría
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadExcelReport({
                storeName: settings.storeName,
                rangeLabel: dateBounds.label,
                orders: scopedOrders,
                expenses: scopedExpenses,
              })
            }
            className="h-9 px-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Exportar Excel</span>
          </button>
          <button
            type="button"
            onClick={onOpenReceiptsTab}
            className="h-9 px-3.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Impresora ({settings.receipt.printerWidth})</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="h-9 px-3.5 rounded-lg border border-[#D4A24C]/45 bg-[#D4A24C]/12 hover:bg-[#D4A24C]/20 text-[#F0CA7D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <div className="bg-[#12110F] border border-[#2A241A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_PILLS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setRange(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                range === p.id
                  ? 'bg-[#D4A24C] text-[#090908]'
                  : 'bg-[#1A1712] text-[#C8BFA9] hover:bg-[#2A241A]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-[#B0A695]">{dateBounds.label}</span>
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#12110F] border border-[#3A3122] text-[#F5EFE4]"
          />
          <span className="text-[#8A7F6E]">hasta</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#12110F] border border-[#3A3122] text-[#F5EFE4]"
          />
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-[#D4A24C]/15 text-[#E5B865] flex items-center justify-center">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Total ventas (cant.)</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{kpis.count}</p>
        </div>
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
            <DollarSign className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Total venta ($)</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{formatCOP(kpis.totalSales)}</p>
        </div>
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Wallet className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Costo de ventas</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{formatCOP(kpis.totalCost)}</p>
        </div>
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Utilidad bruta</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{formatCOP(kpis.grossProfit)}</p>
        </div>
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center">
            <TrendingDown className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Gastos / Egresos</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{formatCOP(kpis.totalExpenses)}</p>
        </div>
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 space-y-2">
          <div className="w-8 h-8 rounded-lg bg-[#D4A24C]/15 text-[#E5B865] flex items-center justify-center">
            <DollarSign className="w-4 h-4" />
          </div>
          <p className="text-[11px] text-[#B0A695]">Efectivo neto</p>
          <p className="text-xl font-bold text-[#E5B865] font-mono tabular-nums">{formatCOP(kpis.netCash)}</p>
        </div>
      </div>

      {/* 6 Sub-tabs */}
      <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-1.5 flex flex-wrap items-center gap-1">
        {[
          { id: 'summary' as const, label: 'Resumen y Gráficas', icon: BarChart3, color: 'text-[#EAE1D2]' },
          ...(canViewSellers
            ? [{ id: 'sellers' as const, label: `Tomadores (${sellerStats.length})`, icon: Users, color: 'text-sky-300' }]
            : []),
          { id: 'shifts' as const, label: `Cierres y Turnos (${shifts.length})`, icon: Wallet, color: 'text-[#EAE1D2]' },
          { id: 'invoices' as const, label: `Facturas (${invoicedOrders.length})`, icon: FileText, color: 'text-[#EAE1D2]' },
          { id: 'voided' as const, label: `Anulados (${voidedOrders.length})`, icon: XCircle, color: 'text-rose-400' },
          { id: 'audit' as const, label: `Auditoría (${auditLogs.length})`, icon: Shield, color: 'text-[#EAE1D2]' },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active ? 'bg-[#D4A24C] text-[#090908]' : `${t.color} hover:bg-[#1E1B15]`
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB: SUMMARY & CHARTS */}
      {subTab === 'summary' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Sales chart */}
            <div className="xl:col-span-8 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#F5EFE4]">Ventas por periodo</h3>
                  <p className="text-[11px] text-[#B0A695]">{dateBounds.label}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-0.5 p-0.5 bg-[#0D0C0A] border border-[#2A241A] rounded-lg text-[11px]">
                    {(['turno', 'dia', 'semana', 'mes', 'meses', 'anio', 'anios'] as Granularity[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGranularity(g)}
                        className={`px-2 py-1 rounded capitalize cursor-pointer ${
                          granularity === g ? 'bg-[#D4A24C] text-[#090908] font-bold' : 'text-[#B0A695] hover:text-[#EAE1D2]'
                        }`}
                      >
                        {g === 'dia' ? 'Día' : g === 'anio' ? 'Año' : g === 'anios' ? 'Años' : g}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-0.5 p-0.5 bg-[#0D0C0A] border border-[#2A241A] rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setChartType('bar')}
                      className={`px-2.5 py-1 rounded cursor-pointer ${
                        chartType === 'bar' ? 'bg-sky-500 text-[#090908] font-bold' : 'text-[#B0A695]'
                      }`}
                    >
                      Barras
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartType('line')}
                      className={`px-2.5 py-1 rounded cursor-pointer ${
                        chartType === 'line' ? 'bg-sky-500 text-[#090908] font-bold' : 'text-[#B0A695]'
                      }`}
                    >
                      Línea
                    </button>
                  </div>
                </div>
              </div>

              {chartSeries.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-[#8A7F6E]">
                  Sin ventas registradas en este periodo.
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[420px] h-auto">
                    <defs>
                      <linearGradient id="posAmberGrad" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#F0CA7D" />
                        <stop offset="100%" stopColor="#9C7129" />
                      </linearGradient>
                    </defs>
                    {[1, 0.75, 0.5, 0.25, 0].map((frac, idx) => {
                      const y = pT + (1 - frac) * plotH;
                      return (
                        <g key={idx}>
                          <line x1={pL} x2={W - pR} y1={y} y2={y} stroke="#2A241A" strokeWidth={1} />
                          <text x={pL - 8} y={y + 3.5} textAnchor="end" fill="#8A7F6E" fontSize="10" style={{ fontFamily: 'var(--font-mono)' }}>
                            {fmtCompact(maxChartValue * frac)}
                          </text>
                        </g>
                      );
                    })}
                    {chartType === 'bar' ? (
                      chartSeries.map((pt, i) => {
                        const slot = plotW / chartSeries.length;
                        const bw = Math.max(8, Math.min(34, slot * 0.55));
                        const x = pL + i * slot + (slot - bw) / 2;
                        const bh = maxChartValue > 0 ? Math.max(3, (pt.value / maxChartValue) * plotH) : 0;
                        const y = pT + plotH - bh;
                        return (
                          <g key={i}>
                            <rect x={x} y={y} width={bw} height={bh} rx={4} fill="url(#posAmberGrad)" />
                            <text x={pL + i * slot + slot / 2} y={H - 12} textAnchor="middle" fill="#B0A695" fontSize="10">
                              {pt.label}
                            </text>
                          </g>
                        );
                      })
                    ) : (
                      <>
                        <polyline
                          fill="none"
                          stroke="#D4A24C"
                          strokeWidth={2.5}
                          points={chartSeries
                            .map((pt, i) => {
                              const x =
                                chartSeries.length === 1
                                  ? pL + plotW / 2
                                  : pL + (i / (chartSeries.length - 1)) * plotW;
                              const y = pT + plotH - (maxChartValue > 0 ? (pt.value / maxChartValue) * plotH : 0);
                              return `${x},${y}`;
                            })
                            .join(' ')}
                        />
                        {chartSeries.map((pt, i) => {
                          const x =
                            chartSeries.length === 1
                              ? pL + plotW / 2
                              : pL + (i / (chartSeries.length - 1)) * plotW;
                          const y = pT + plotH - (maxChartValue > 0 ? (pt.value / maxChartValue) * plotH : 0);
                          return (
                            <g key={i}>
                              <circle cx={x} cy={y} r={4} fill="#F0CA7D" />
                              <text x={x} y={H - 12} textAnchor="middle" fill="#B0A695" fontSize="10">
                                {pt.label}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    )}
                  </svg>
                </div>
              )}

              <div className="pt-2 border-t border-[#2A241A] flex flex-wrap gap-5 text-xs text-[#B0A695]">
                <span>
                  Total gráfico: <strong className="text-[#E5B865] font-mono">{formatCOP(kpis.totalSales)}</strong>
                </span>
                <span>
                  Ventas: <strong className="text-emerald-400 font-mono">{kpis.count}</strong>
                </span>
                {peakPoint && (
                  <span>
                    Pico: <strong className="text-sky-400 font-mono">{formatCOP(peakPoint.value)}</strong> ({peakPoint.label})
                  </span>
                )}
              </div>
            </div>

            {/* Payment methods donut */}
            <div className="xl:col-span-4 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 flex flex-col justify-between gap-4">
              <h3 className="text-sm font-semibold text-[#F5EFE4]">Métodos de pago</h3>
              <div className="flex items-center justify-center">
                <div className="relative w-40 h-40">
                  <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
                    <circle cx="64" cy="64" r={radius} fill="none" stroke="#2A241A" strokeWidth="18" />
                    {donutSegs.map((seg) => (
                      <circle
                        key={seg.method}
                        cx="64"
                        cy="64"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="18"
                        strokeDasharray={seg.dash}
                        strokeDashoffset={seg.offset}
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="text-[10px] text-[#B0A695]">Total</span>
                    <span className="text-xs font-bold font-mono text-[#E5B865] tabular-nums">
                      {formatCOP(kpis.totalSales)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                {paymentBreakdown.length === 0 ? (
                  <p className="text-center text-[#8A7F6E]">Sin datos de pago.</p>
                ) : (
                  paymentBreakdown.map((seg) => (
                    <div key={seg.method} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[#C8BFA9]">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: seg.color }} />
                        <span>{seg.label}</span>
                      </span>
                      <span className="font-mono tabular-nums">
                        <strong className="text-[#E5B865]">{formatCOP(seg.value)}</strong>{' '}
                        <span className="text-[#8A7F6E]">{seg.pct.toFixed(1)}%</span>
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Top 10 selling products */}
          <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#F5EFE4]">Top 10 productos más vendidos</h3>
              <div className="flex items-center gap-0.5 p-0.5 bg-[#0D0C0A] border border-[#2A241A] rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setTopMetric('revenue')}
                  className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                    topMetric === 'revenue' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#B0A695]'
                  }`}
                >
                  Ingresos ($)
                </button>
                <button
                  type="button"
                  onClick={() => setTopMetric('units')}
                  className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                    topMetric === 'units' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#B0A695]'
                  }`}
                >
                  Unidades
                </button>
              </div>
            </div>

            {top10Products.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#8A7F6E]">Sin ventas en este periodo.</p>
            ) : (
              <div className="space-y-3">
                {top10Products.map((p) => {
                  const val = topMetric === 'revenue' ? p.revenue : p.units;
                  const pct = maxTopVal > 0 ? Math.max(4, (val / maxTopVal) * 100) : 0;
                  return (
                    <div key={p.id} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <span className="col-span-4 sm:col-span-3 truncate text-[#EAE1D2] font-medium text-right">
                        {p.name}
                      </span>
                      <div className="col-span-5 sm:col-span-7 h-5 bg-[#1E1B15] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#B8842F] via-[#E5B865] to-[#F3D58C]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="col-span-3 sm:col-span-2 text-right font-mono font-bold text-[#E5B865] tabular-nums">
                        {topMetric === 'revenue' ? formatCOP(p.revenue) : `${p.units} uds`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Minimum Stock Alerts table */}
          <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-[#2A241A] flex items-center gap-2 text-sm font-semibold text-[#F5EFE4]">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              <span>Alertas de Stock Mínimo ({lowStockAlerts.length})</span>
            </div>
            <table className="w-full text-left border-collapse min-w-[500px] text-xs">
              <thead>
                <tr className="border-b border-[#2A241A] text-[11px] uppercase tracking-wide text-[#B0A695]">
                  <th className="py-3 px-5">Producto</th>
                  <th className="py-3 px-4 text-center">Stock actual</th>
                  <th className="py-3 px-4 text-center">Mínimo</th>
                  <th className="py-3 px-5 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A241A]">
                {lowStockAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#8A7F6E]">
                      Todo el inventario está por encima del stock mínimo.
                    </td>
                  </tr>
                ) : (
                  lowStockAlerts.map((a) => (
                    <tr key={a.product.id}>
                      <td className="py-3 px-5 font-semibold text-[#F5EFE4]">{a.product.name}</td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-rose-400 tabular-nums">
                        {a.stock}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[#B0A695] tabular-nums">
                        {a.min}
                      </td>
                      <td className="py-3 px-5 text-center">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#D4A24C]/15 border border-[#D4A24C]/35 text-[#F0CA7D] text-[10px] font-bold">
                          {a.stock === 0 ? 'AGOTADO' : 'BAJO'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB: SELLERS */}
      {subTab === 'sellers' && canViewSellers && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#2A241A] text-[#B0A695]">
                <th className="py-3 px-5">Vendedor / Origen</th>
                <th className="py-3 px-4 text-right">Ventas</th>
                <th className="py-3 px-5 text-right">Total vendido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A241A]">
              {sellerStats.length === 0 ? (
                <tr><td colSpan={3} className="py-10 text-center text-[#8A7F6E]">Sin ventas en este periodo.</td></tr>
              ) : (
                sellerStats.map((s) => (
                  <tr key={s.name}>
                    <td className="py-3 px-5 font-semibold text-[#F5EFE4]">{s.name}</td>
                    <td className="py-3 px-4 text-right font-mono text-[#C8BFA9] tabular-nums">{s.count}</td>
                    <td className="py-3 px-5 text-right font-mono font-bold text-[#E5B865] tabular-nums">{formatCOP(s.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUB-TAB: SHIFTS */}
      {subTab === 'shifts' && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px] text-xs">
            <thead>
              <tr className="border-b border-[#2A241A] text-[#B0A695]">
                <th className="py-3 px-4">Apertura</th>
                <th className="py-3 px-4">Cierre</th>
                <th className="py-3 px-4 text-right">Base</th>
                <th className="py-3 px-4 text-right">Esperado</th>
                <th className="py-3 px-4 text-right">Contado</th>
                <th className="py-3 px-4 text-right">Diferencia</th>
                <th className="py-3 px-4">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A241A]">
              {shifts.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-[#8A7F6E]">Sin turnos registrados.</td></tr>
              ) : (
                shifts.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 text-[#EAE1D2] tabular-nums">{formatDateTimeCO(s.openedAt)}</td>
                    <td className="py-3 px-4 text-[#B0A695] tabular-nums">{s.closedAt ? formatDateTimeCO(s.closedAt) : '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCOP(s.openingAmount)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{s.expectedCash !== null ? formatCOP(s.expectedCash) : '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{s.closingCountedAmount !== null ? formatCOP(s.closingCountedAmount) : '—'}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${(s.difference ?? 0) < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {s.difference !== null ? formatCOP(s.difference) : '—'}
                    </td>
                    <td className="py-3 px-4 uppercase text-[10px] font-bold">{s.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUB-TAB: INVOICES */}
      {subTab === 'invoices' && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px] text-xs">
            <thead>
              <tr className="border-b border-[#2A241A] text-[#B0A695]">
                <th className="py-3 px-4">Factura</th>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Pago</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A241A]">
              {invoicedOrders.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-[#8A7F6E]">Sin facturas emitidas en este periodo.</td></tr>
              ) : (
                invoicedOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 px-4 font-mono font-bold text-[#E5B865]">{o.invoiceNumber}</td>
                    <td className="py-3 px-4 text-[#B0A695] tabular-nums">{formatDateTimeCO(o.invoicedAt || o.createdAt)}</td>
                    <td className="py-3 px-4 text-[#F5EFE4]">{o.customerName}</td>
                    <td className="py-3 px-4 text-[#C8BFA9]">{PAYMENT_METHOD_LABELS[o.paymentMethod]}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#F5EFE4] tabular-nums">{formatCOP(o.total)}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(o, 'thermal')}
                        className="px-2.5 py-1 rounded border border-[#3A3122] hover:border-[#D4A24C] text-[#F0CA7D] cursor-pointer"
                      >
                        Tirilla
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(o, 'standard')}
                        className="px-2.5 py-1 rounded border border-[#3A3122] hover:border-[#D4A24C]/65 text-[#EAE1D2] cursor-pointer"
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUB-TAB: VOIDED */}
      {subTab === 'voided' && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-[#2A241A] text-[#B0A695]">
                <th className="py-3 px-4">Pedido / Factura</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Motivo</th>
                <th className="py-3 px-4">Anulado por</th>
                <th className="py-3 px-4 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A241A]">
              {voidedOrders.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-[#8A7F6E]">Sin pedidos anulados en este periodo.</td></tr>
              ) : (
                voidedOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 px-4 font-mono text-rose-400">{o.invoiceNumber || o.orderNumber}</td>
                    <td className="py-3 px-4 text-[#F5EFE4]">{o.customerName}</td>
                    <td className="py-3 px-4 text-[#C8BFA9]">{o.voidReason || 'Sin motivo'}</td>
                    <td className="py-3 px-4 text-[#B0A695]">{o.voidedBy || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono text-rose-400 tabular-nums">{formatCOP(o.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUB-TAB: AUDIT */}
      {subTab === 'audit' && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-[#2A241A] text-[#B0A695]">
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Acción</th>
                <th className="py-3 px-4">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A241A]">
              {auditLogs.length === 0 ? (
                <tr><td colSpan={4} className="py-10 text-center text-[#8A7F6E]">Sin eventos de auditoría aún.</td></tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 text-[#B0A695] tabular-nums whitespace-nowrap">{formatDateTimeCO(log.createdAt)}</td>
                    <td className="py-2.5 px-4 text-[#EAE1D2]">{log.actorName} <span className="text-[#8A7F6E]">({log.actorRole})</span></td>
                    <td className="py-2.5 px-4 font-mono text-[#E5B865]">{log.action}</td>
                    <td className="py-2.5 px-4 text-[#C8BFA9]">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
