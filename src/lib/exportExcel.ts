import { formatCOP, formatDateTimeCO, type CashExpense, type Order } from '../types/store';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadExcelReport(params: {
  storeName: string;
  rangeLabel: string;
  orders: Order[];
  expenses: CashExpense[];
}): void {
  const { storeName, rangeLabel, orders, expenses } = params;
  const rows: string[] = [];

  rows.push([storeName, 'Reporte de Ventas y Anulaciones', rangeLabel].map(escapeCsvCell).join(';'));
  rows.push('');

  // Orders section
  rows.push(
    [
      'Pedido',
      'Factura',
      'Fecha',
      'Origen',
      'Cliente',
      'Celular',
      'Sede/Zona',
      'Vendedor',
      'Método Pago',
      'Estado Pedido',
      'Estado Pago',
      'Subtotal',
      'Envío',
      'Total',
      'Costo',
      'Utilidad',
      'Motivo Anulación',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const order of orders) {
    const isVoid = order.status === 'Cancelado';
    const profit = isVoid ? 0 : order.total - (order.costTotal || 0) - order.shippingCost;
    rows.push(
      [
        order.orderNumber,
        order.invoiceNumber || '',
        formatDateTimeCO(order.createdAt),
        order.source === 'pos' ? 'Caja POS' : 'Tienda Online',
        order.customerName,
        order.customerPhone,
        order.zoneName || '',
        order.sellerName || '',
        order.paymentMethod,
        order.status,
        order.paymentStatus,
        order.subtotal,
        order.shippingCost,
        order.total,
        order.costTotal || 0,
        profit,
        order.voidReason || '',
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  if (expenses.length > 0) {
    rows.push('');
    rows.push(['Egresos / Gastos', 'Categoría', 'Descripción', 'Registrado por', 'Monto'].map(escapeCsvCell).join(';'));
    for (const exp of expenses) {
      rows.push(
        [formatDateTimeCO(exp.createdAt), exp.category, exp.description, exp.createdByName, exp.amount]
          .map(escapeCsvCell)
          .join(';')
      );
    }
  }

  const validOrders = orders.filter((o) => o.status !== 'Cancelado');
  const totalSales = validOrders.reduce((s, o) => s + o.total, 0);
  const totalCost = validOrders.reduce((s, o) => s + (o.costTotal || 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  rows.push('');
  rows.push(['RESUMEN', 'Total Venta', formatCOP(totalSales), 'Costo', formatCOP(totalCost), 'Utilidad Bruta', formatCOP(totalSales - totalCost), 'Gastos', formatCOP(totalExpenses)].map(escapeCsvCell).join(';'));

  // UTF-8 BOM makes Excel open Spanish accents and semicolon columns cleanly
  const blob = new Blob([`\uFEFF${rows.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeRange = rangeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  anchor.href = url;
  anchor.download = `reporte-${storeName.toLowerCase().replace(/\s+/g, '-')}-${safeRange}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
