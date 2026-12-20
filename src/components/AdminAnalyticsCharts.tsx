import { useMemo, useState } from 'react';
import {
  ORDER_STATUSES,
  formatCOP,
  getTotalAvailableStock,
  type Category,
  type Order,
  type OrderStatus,
  type Product,
} from '../types/store';

type DateRangeKey = '7d' | '14d' | '30d' | 'all';
type CategoryMetric = 'revenue' | 'stock';

interface AdminAnalyticsChartsProps {
  orders: Order[];
  products: Product[];
  categories: Category[];
  onFilterOrdersByStatus: (status: 'Todos' | OrderStatus) => void;
}

const STATUS_COLORS: Record<OrderStatus, string> = {
  Pendiente: '#A65F00',
  Confirmado: '#1D4ED8',
  'En camino': '#6D28D9',
  Entregado: '#15693A',
  Cancelado: '#8C2D25',
};

const RANGE_OPTIONS: { id: DateRangeKey; label: string }[] = [
  { id: '7d', label: '7 días' },
  { id: '14d', label: '14 días' },
  { id: '30d', label: '30 días' },
  { id: 'all', label: 'Todo' },
];

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDayLabel(date: Date): string {
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
  })
    .format(date)
    .replace('.', '');
}

function formatCompactCOP(value: number): string {
  if (value >= 1_000_000) {
    const num = value / 1_000_000;
    return `$${num % 1 === 0 ? num.toFixed(0) : num.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    return `$${Math.round(value / 1_000)}k`;
  }
  return `$${Math.round(value)}`;
}

interface DayBucket {
  key: string;
  label: string;
  revenue: number;
  orderCount: number;
}

export function AdminAnalyticsCharts({
  orders,
  products,
  categories,
  onFilterOrdersByStatus,
}: AdminAnalyticsChartsProps) {
  const [range, setRange] = useState<DateRangeKey>('7d');
  const [categoryMetric, setCategoryMetric] = useState<CategoryMetric>('revenue');
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<OrderStatus | null>(null);

  // Filter valid orders for period metrics
  const filteredRangeOrders = useMemo(() => {
    if (range === 'all') return orders;
    const days = range === '7d' ? 7 : range === '14d' ? 14 : 30;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const startMs = start.getTime();
    return orders.filter((o) => {
      const ts = new Date(o.createdAt).getTime();
      return Number.isFinite(ts) && ts >= startMs;
    });
  }, [orders, range]);

  // Daily revenue & orders series
  const dailySeries = useMemo<DayBucket[]>(() => {
    const buckets = new Map<string, DayBucket>();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (range === 'all') {
      const validDates = orders
        .map((o) => new Date(o.createdAt))
        .filter((d) => !Number.isNaN(d.getTime()))
        .sort((a, b) => a.getTime() - b.getTime());

      if (validDates.length > 0) {
        const firstDay = new Date(validDates[0]);
        firstDay.setHours(0, 0, 0, 0);
        const lastDay = validDates[validDates.length - 1] > today ? new Date(validDates[validDates.length - 1]) : today;
        lastDay.setHours(0, 0, 0, 0);
        const spanDays = Math.min(
          60,
          Math.max(1, Math.round((lastDay.getTime() - firstDay.getTime()) / 86_400_000) + 1)
        );
        const startDay = new Date(lastDay);
        startDay.setDate(lastDay.getDate() - (spanDays - 1));
        for (let i = 0; i < spanDays; i += 1) {
          const d = new Date(startDay);
          d.setDate(startDay.getDate() + i);
          const key = toLocalDayKey(d);
          buckets.set(key, { key, label: formatShortDayLabel(d), revenue: 0, orderCount: 0 });
        }
      }
    } else {
      const days = range === '7d' ? 7 : range === '14d' ? 14 : 30;
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = toLocalDayKey(d);
        buckets.set(key, { key, label: formatShortDayLabel(d), revenue: 0, orderCount: 0 });
      }
    }

    for (const order of filteredRangeOrders) {
      const d = new Date(order.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDayKey(d);
      let bucket = buckets.get(key);
      if (!bucket) {
        if (range !== 'all') continue;
        bucket = { key, label: formatShortDayLabel(d), revenue: 0, orderCount: 0 };
        buckets.set(key, bucket);
      }
      if (order.status !== 'Cancelado') {
        bucket.revenue += order.total;
        bucket.orderCount += 1;
      }
    }

    return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [filteredRangeOrders, orders, range]);

  const periodStats = useMemo(() => {
    const validOrders = filteredRangeOrders.filter((o) => o.status !== 'Cancelado');
    const revenue = validOrders.reduce((sum, o) => sum + o.total, 0);
    const avgTicket = validOrders.length > 0 ? Math.round(revenue / validOrders.length) : 0;
    const confirmedOrDone = filteredRangeOrders.filter(
      (o) => o.status === 'Confirmado' || o.status === 'En camino' || o.status === 'Entregado'
    ).length;
    const confirmationRate =
      filteredRangeOrders.length > 0
        ? Math.round((confirmedOrDone / filteredRangeOrders.length) * 100)
        : 0;
    return {
      revenue,
      orderCount: validOrders.length,
      avgTicket,
      confirmationRate,
    };
  }, [filteredRangeOrders]);

  const maxDailyRevenue = useMemo(
    () => Math.max(...dailySeries.map((d) => d.revenue), 0),
    [dailySeries]
  );

  // Order status donut distribution
  const statusData = useMemo(() => {
    const map = new Map<OrderStatus, { count: number; total: number }>();
    for (const st of ORDER_STATUSES) {
      map.set(st, { count: 0, total: 0 });
    }
    for (const order of orders) {
      const entry = map.get(order.status) ?? { count: 0, total: 0 };
      entry.count += 1;
      entry.total += order.total;
      map.set(order.status, entry);
    }
    const totalCount = orders.length;
    return ORDER_STATUSES.map((status) => {
      const entry = map.get(status) ?? { count: 0, total: 0 };
      return {
        status,
        color: STATUS_COLORS[status],
        count: entry.count,
        total: entry.total,
        pct: totalCount > 0 ? (entry.count / totalCount) * 100 : 0,
      };
    });
  }, [orders]);

  // Donut SVG geometry (using circle strokeDasharray to avoid 360deg arc edge case)
  const donutRadius = 52;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    let offset = 0;
    return statusData
      .filter((item) => item.count > 0)
      .map((item) => {
        const length = (item.pct / 100) * donutCircumference;
        const segment = {
          ...item,
          dashArray: `${length} ${donutCircumference}`,
          dashOffset: -offset,
        };
        offset += length;
        return segment;
      });
  }, [statusData, donutCircumference]);

  const activeDonutInfo = useMemo(() => {
    if (hoveredStatus) {
      const found = statusData.find((s) => s.status === hoveredStatus);
      if (found) {
        return {
          title: found.status,
          value: String(found.count),
          subtitle: `${Math.round(found.pct)}% · ${formatCompactCOP(found.total)}`,
        };
      }
    }
    return {
      title: 'Total pedidos',
      value: String(orders.length),
      subtitle: `${orders.filter((o) => o.status !== 'Cancelado').length} activos`,
    };
  }, [hoveredStatus, statusData, orders]);

  // Category metrics (revenue from non-cancelled orders vs current stock)
  const categoryStats = useMemo(() => {
    const productCategoryById = new Map<string, string>();
    const stockByCategory = new Map<string, number>();
    const revenueByCategory = new Map<string, number>();
    const pairsSoldByCategory = new Map<string, number>();
    const categoryNames = new Set<string>(categories.map((c) => c.name));

    for (const name of categoryNames) {
      stockByCategory.set(name, 0);
      revenueByCategory.set(name, 0);
      pairsSoldByCategory.set(name, 0);
    }

    for (const p of products) {
      categoryNames.add(p.category);
      productCategoryById.set(p.id, p.category);
      stockByCategory.set(p.category, (stockByCategory.get(p.category) ?? 0) + getTotalAvailableStock(p));
    }

    for (const order of orders) {
      if (order.status === 'Cancelado') continue;
      for (const item of order.items) {
        const cat = productCategoryById.get(item.productId);
        if (!cat) continue;
        revenueByCategory.set(cat, (revenueByCategory.get(cat) ?? 0) + item.unitPrice * item.quantity);
        pairsSoldByCategory.set(cat, (pairsSoldByCategory.get(cat) ?? 0) + item.quantity);
      }
    }

    const rows = Array.from(categoryNames).map((category) => ({
      category,
      stock: stockByCategory.get(category) ?? 0,
      revenue: revenueByCategory.get(category) ?? 0,
      pairsSold: pairsSoldByCategory.get(category) ?? 0,
    }));

    return [...rows].sort((a, b) =>
      categoryMetric === 'revenue' ? b.revenue - a.revenue : b.stock - a.stock
    );
  }, [orders, products, categories, categoryMetric]);

  const maxCategoryValue = useMemo(
    () =>
      Math.max(
        ...categoryStats.map((c) => (categoryMetric === 'revenue' ? c.revenue : c.stock)),
        0
      ),
    [categoryStats, categoryMetric]
  );

  // Top selling products
  const topProducts = useMemo(() => {
    const map = new Map<string, { id: string; name: string; brand: string; units: number; revenue: number }>();
    for (const order of orders) {
      if (order.status === 'Cancelado') continue;
      for (const item of order.items) {
        const existing = map.get(item.productId) ?? {
          id: item.productId,
          name: item.name,
          brand: item.brand,
          units: 0,
          revenue: 0,
        };
        existing.units += item.quantity;
        existing.revenue += item.unitPrice * item.quantity;
        map.set(item.productId, existing);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, 5);
  }, [orders]);

  const maxTopUnits = useMemo(
    () => Math.max(...topProducts.map((p) => p.units), 0),
    [topProducts]
  );

  // Delivery & payment split (non-cancelled orders)
  const orderMix = useMemo(() => {
    const active = orders.filter((o) => o.status !== 'Cancelado');
    const total = active.length;
    const domicilio = active.filter((o) => o.deliveryType === 'domicilio').length;
    const recoger = total - domicilio;
    const contraentrega = active.filter((o) => o.paymentMethod === 'contraentrega').length;
    const transferencia = total - contraentrega;
    const domicilioPct = total > 0 ? Math.round((domicilio / total) * 100) : 0;
    const contraentregaPct = total > 0 ? Math.round((contraentrega / total) * 100) : 0;
    return {
      total,
      domicilio,
      recoger,
      domicilioPct,
      recogerPct: total > 0 ? 100 - domicilioPct : 0,
      contraentrega,
      transferencia,
      contraentregaPct,
      transferenciaPct: total > 0 ? 100 - contraentregaPct : 0,
    };
  }, [orders]);

  const hoveredDay = hoveredDayKey ? dailySeries.find((d) => d.key === hoveredDayKey) ?? null : null;

  // Bar chart layout math
  const chartW = 560;
  const chartH = 200;
  const padL = 48;
  const padR = 14;
  const padT = 18;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const tickValues =
    maxDailyRevenue > 0
      ? [maxDailyRevenue, maxDailyRevenue * 0.5, 0]
      : [100_000, 50_000, 0];
  const labelStride = Math.max(1, Math.ceil(dailySeries.length / 8));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#141414]">Indicadores y gráficos</h2>
          <p className="text-xs text-[#61615C]">
            Métricas actualizadas en tiempo real a partir de pedidos e inventario
          </p>
        </div>
      </div>

      {/* Row 1: Revenue Trend + Order Status Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Daily Revenue Bar Chart */}
        <div className="xl:col-span-8 bg-white border border-[#E5E5E1] rounded-lg p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">Ingresos por día</h3>
              <p className="text-xs text-[#61615C] mt-0.5 tabular-nums">
                {hoveredDay
                  ? `${hoveredDay.label}: ${formatCOP(hoveredDay.revenue)} · ${hoveredDay.orderCount} ${hoveredDay.orderCount === 1 ? 'pedido' : 'pedidos'}`
                  : `Total periodo: ${formatCOP(periodStats.revenue)} (${periodStats.orderCount} ${periodStats.orderCount === 1 ? 'pedido válido' : 'pedidos válidos'})`}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EAEAE5] rounded-md self-start">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setRange(opt.id);
                    setHoveredDayKey(null);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                    range === opt.id
                      ? 'bg-white text-[#141414] shadow-xs'
                      : 'text-[#52524E] hover:text-[#141414]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Period Micro KPIs */}
          <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#EFEFED] text-xs">
            <div>
              <p className="text-[#61615C]">Ticket promedio</p>
              <p className="mt-0.5 font-semibold text-[#141414] tabular-nums">
                {formatCOP(periodStats.avgTicket)}
              </p>
            </div>
            <div>
              <p className="text-[#61615C]">Pedidos válidos</p>
              <p className="mt-0.5 font-semibold text-[#141414] tabular-nums">
                {periodStats.orderCount}
              </p>
            </div>
            <div>
              <p className="text-[#61615C]">Confirmación</p>
              <p className="mt-0.5 font-semibold text-[#15693A] tabular-nums">
                {periodStats.confirmationRate}%
              </p>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="h-[200px] flex items-center justify-center text-xs text-[#61615C]">
              Aún no hay datos de ventas para graficar.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[400px] h-auto"
                role="img"
                aria-label="Gráfico de barras de ingresos diarios"
              >
                {/* Horizontal grid lines */}
                {tickValues.map((val, idx) => {
                  const y = padT + (idx / (tickValues.length - 1)) * plotH;
                  return (
                    <g key={idx}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke={idx === tickValues.length - 1 ? '#D4D4CE' : '#EFEFED'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="#7A7A75"
                        fontSize="10"
                        className="tabular-nums"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {formatCompactCOP(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Bars */}
                {dailySeries.map((day, idx) => {
                  const slotW = plotW / dailySeries.length;
                  const barW = Math.max(4, Math.min(34, slotW * 0.62));
                  const x = padL + idx * slotW + (slotW - barW) / 2;
                  const normalizedMax = maxDailyRevenue > 0 ? maxDailyRevenue : 1;
                  const rawH = (day.revenue / normalizedMax) * plotH;
                  const barH = day.revenue > 0 ? Math.max(4, rawH) : 0;
                  const y = padT + plotH - barH;
                  const isHovered = hoveredDayKey === day.key;
                  const showLabel = idx % labelStride === 0 || idx === dailySeries.length - 1;

                  return (
                    <g
                      key={day.key}
                      onMouseEnter={() => setHoveredDayKey(day.key)}
                      onMouseLeave={() => setHoveredDayKey(null)}
                      className="cursor-pointer"
                    >
                      {/* Invisible full-height hover column */}
                      <rect
                        x={padL + idx * slotW}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill={isHovered ? '#F4F4F0' : 'transparent'}
                      />
                      {barH > 0 ? (
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={3}
                          fill={isHovered ? '#15693A' : '#141414'}
                          style={{ transition: 'fill 150ms ease' }}
                        />
                      ) : (
                        <rect
                          x={x}
                          y={padT + plotH - 2}
                          width={barW}
                          height={2}
                          rx={1}
                          fill="#E5E5E1"
                        />
                      )}
                      {showLabel && (
                        <text
                          x={padL + idx * slotW + slotW / 2}
                          y={chartH - 10}
                          textAnchor="middle"
                          fill={isHovered ? '#141414' : '#7A7A75'}
                          fontSize="10"
                          fontWeight={isHovered ? 600 : 400}
                        >
                          {day.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Order Status Donut Chart */}
        <div className="xl:col-span-4 bg-white border border-[#E5E5E1] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#141414]">Pedidos por estado</h3>
            <p className="text-xs text-[#61615C] mt-0.5">
              Pulsa un estado para filtrar la bandeja
            </p>
          </div>

          <div className="flex items-center justify-center py-1">
            <div className="relative w-[144px] h-[144px]">
              <svg
                viewBox="0 0 132 132"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="Distribución de pedidos por estado"
              >
                <circle
                  cx="66"
                  cy="66"
                  r={donutRadius}
                  fill="none"
                  stroke="#EFEFED"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.status}
                    cx="66"
                    cy="66"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredStatus === seg.status ? 19 : 16}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    opacity={hoveredStatus && hoveredStatus !== seg.status ? 0.35 : 1}
                    onMouseEnter={() => setHoveredStatus(seg.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                    onClick={() => onFilterOrdersByStatus(seg.status)}
                    className="cursor-pointer transition-all duration-150"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                <span className="text-[10px] text-[#61615C] leading-tight">
                  {activeDonutInfo.title}
                </span>
                <span className="text-2xl font-semibold text-[#141414] leading-tight tabular-nums">
                  {activeDonutInfo.value}
                </span>
                <span className="text-[10px] font-mono text-[#61615C] leading-tight truncate max-w-full tabular-nums">
                  {activeDonutInfo.subtitle}
                </span>
              </div>
            </div>
          </div>

          <div className="divide-y divide-[#EFEFED]">
            {statusData.map((item) => (
              <button
                key={item.status}
                type="button"
                onMouseEnter={() => setHoveredStatus(item.status)}
                onMouseLeave={() => setHoveredStatus(null)}
                onClick={() => onFilterOrdersByStatus(item.status)}
                className="w-full py-2 flex items-center justify-between text-xs hover:bg-[#FAF9F6] px-1 rounded transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-[#3A3A36]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-medium">{item.status}</span>
                </span>
                <span className="font-mono text-[#141414] tabular-nums">
                  {item.count}{' '}
                  <span className="text-[#7A7A75]">({Math.round(item.pct)}%)</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Category Chart + Top Products & Payment/Delivery Mix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Category Horizontal Bar Chart */}
        <div className="xl:col-span-6 bg-white border border-[#E5E5E1] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">Desempeño por categoría</h3>
              <p className="text-xs text-[#61615C] mt-0.5">
                {categoryMetric === 'revenue'
                  ? 'Ingresos de pedidos no cancelados'
                  : 'Pares disponibles actualmente en inventario'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EAEAE5] rounded-md">
              <button
                type="button"
                onClick={() => setCategoryMetric('revenue')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                  categoryMetric === 'revenue'
                    ? 'bg-white text-[#141414] shadow-xs'
                    : 'text-[#52524E] hover:text-[#141414]'
                }`}
              >
                Ingresos
              </button>
              <button
                type="button"
                onClick={() => setCategoryMetric('stock')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                  categoryMetric === 'stock'
                    ? 'bg-white text-[#141414] shadow-xs'
                    : 'text-[#52524E] hover:text-[#141414]'
                }`}
              >
                Stock
              </button>
            </div>
          </div>

          {categoryStats.length === 0 ? (
            <p className="text-xs text-[#61615C] py-6 text-center">
              Aún no hay categorías creadas. Créalas en la pestaña Categorías.
            </p>
          ) : (
            <div className="space-y-3.5 pt-1">
              {categoryStats.map((row) => {
                const value = categoryMetric === 'revenue' ? row.revenue : row.stock;
                const widthPct = maxCategoryValue > 0 ? (value / maxCategoryValue) * 100 : 0;
                return (
                  <div key={row.category} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-[#141414]">{row.category}</span>
                      <span className="font-mono text-[#52524E] tabular-nums">
                        {categoryMetric === 'revenue'
                          ? `${formatCOP(row.revenue)} (${row.pairsSold} ${row.pairsSold === 1 ? 'par' : 'pares'})`
                          : `${row.stock} ${row.stock === 1 ? 'par' : 'pares'}`}
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-[#EFEFED] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${value > 0 ? Math.max(4, widthPct) : 0}%`,
                          backgroundColor: categoryMetric === 'revenue' ? '#141414' : '#15693A',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Selling Models + Delivery & Payment Mix */}
        <div className="xl:col-span-6 bg-white border border-[#E5E5E1] rounded-lg p-5 space-y-5">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">Modelos más vendidos</h3>
              <p className="text-xs text-[#61615C] mt-0.5">
                Basado en pedidos activos (sin cancelaciones)
              </p>
            </div>

            {topProducts.length === 0 ? (
              <p className="text-xs text-[#61615C] py-3">
                Todavía no hay ventas registradas para calcular el ranking.
              </p>
            ) : (
              <div className="space-y-3">
                {topProducts.map((item, idx) => {
                  const widthPct = maxTopUnits > 0 ? (item.units / maxTopUnits) * 100 : 0;
                  return (
                    <div key={item.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-[#141414] font-medium">
                          <span className="font-mono text-[#7A7A75] mr-1.5">{idx + 1}.</span>
                          {item.name}
                        </span>
                        <span className="font-mono text-[#52524E] shrink-0 tabular-nums">
                          {item.units} {item.units === 1 ? 'par' : 'pares'} ·{' '}
                          {formatCompactCOP(item.revenue)}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#EFEFED] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1D4ED8] rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(6, widthPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#EFEFED] space-y-4">
            <h3 className="text-sm font-semibold text-[#141414]">
              Preferencias de entrega y pago
            </h3>

            {/* Delivery mix bar */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#3A3A36]">
                  Domicilio <span className="font-mono text-[#141414] tabular-nums">{orderMix.domicilioPct}%</span>
                </span>
                <span className="text-[#3A3A36]">
                  Recoger <span className="font-mono text-[#141414] tabular-nums">{orderMix.recogerPct}%</span>
                </span>
              </div>
              <div className="h-2.5 w-full bg-[#EFEFED] rounded-full overflow-hidden flex">
                {orderMix.total > 0 && (
                  <>
                    <div
                      className="h-full bg-[#141414] transition-all duration-300"
                      style={{ width: `${orderMix.domicilioPct}%` }}
                      title={`Domicilio: ${orderMix.domicilio}`}
                    />
                    <div
                      className="h-full bg-[#B5B5AE] transition-all duration-300"
                      style={{ width: `${orderMix.recogerPct}%` }}
                      title={`Recoger en tienda: ${orderMix.recoger}`}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Payment mix bar */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#3A3A36]">
                  Contraentrega <span className="font-mono text-[#141414] tabular-nums">{orderMix.contraentregaPct}%</span>
                </span>
                <span className="text-[#3A3A36]">
                  Transferencia <span className="font-mono text-[#141414] tabular-nums">{orderMix.transferenciaPct}%</span>
                </span>
              </div>
              <div className="h-2.5 w-full bg-[#EFEFED] rounded-full overflow-hidden flex">
                {orderMix.total > 0 && (
                  <>
                    <div
                      className="h-full bg-[#15693A] transition-all duration-300"
                      style={{ width: `${orderMix.contraentregaPct}%` }}
                      title={`Contraentrega: ${orderMix.contraentrega}`}
                    />
                    <div
                      className="h-full bg-[#6D28D9] transition-all duration-300"
                      style={{ width: `${orderMix.transferenciaPct}%` }}
                      title={`Transferencia: ${orderMix.transferencia}`}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
