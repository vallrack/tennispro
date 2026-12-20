import { FormEvent, useMemo, useState } from 'react';
import { LockOpen, MinusCircle, Trash2 } from 'lucide-react';
import {
  formatCOP,
  formatDateTimeCO,
  type CashExpense,
  type CashShift,
  type Order,
} from '../../types/store';

interface CashControlViewProps {
  token: string;
  shifts: CashShift[];
  expenses: CashExpense[];
  activeShift: CashShift | null;
  orders: Order[];
  onCashUpdated: (nextShifts: CashShift[], nextExpenses: CashExpense[]) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

export function CashControlView({
  token,
  shifts,
  expenses,
  activeShift,
  orders,
  onCashUpdated,
  onSessionExpired,
  onNotify,
}: CashControlViewProps) {
  const [openingAmount, setOpeningAmount] = useState('0');
  const [openNotes, setOpenNotes] = useState('');
  const [countedAmount, setCountedAmount] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState('Operación');
  const [expDesc, setExpDesc] = useState('');
  const [busy, setBusy] = useState(false);

  const activeStats = useMemo(() => {
    if (!activeShift) return { cashSales: 0, digitalSales: 0, shiftExpenses: 0, expectedCash: 0 };
    const startMs = new Date(activeShift.openedAt).getTime();
    let cashSales = 0;
    let digitalSales = 0;
    for (const o of orders) {
      if (o.status === 'Cancelado') continue;
      const inShift = o.shiftId === activeShift.id || new Date(o.createdAt).getTime() >= startMs;
      if (!inShift) continue;
      if (o.paymentMethod === 'efectivo' || (o.paymentMethod === 'contraentrega' && o.status === 'Entregado')) {
        cashSales += o.total;
      } else if (o.paymentMethod === 'nequi' || o.paymentMethod === 'transferencia') {
        digitalSales += o.total;
      }
    }
    const shiftExpenses = expenses
      .filter((e) => e.shiftId === activeShift.id || new Date(e.createdAt).getTime() >= startMs)
      .reduce((sum, e) => sum + e.amount, 0);
    return {
      cashSales,
      digitalSales,
      shiftExpenses,
      expectedCash: Math.max(0, activeShift.openingAmount + cashSales - shiftExpenses),
    };
  }, [activeShift, orders, expenses]);

  const handleOpenShift = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/cash/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ openingAmount: Math.max(0, Number(openingAmount) || 0), notes: openNotes }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.shift) {
        onNotify(data.error || 'No se pudo abrir el turno.');
        return;
      }
      onCashUpdated([data.shift as CashShift, ...shifts], expenses);
      setOpenNotes('');
      onNotify('Turno de caja abierto.');
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/cash/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ countedAmount: Math.max(0, Number(countedAmount) || 0), notes: closeNotes }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.shift) {
        onNotify(data.error || 'No se pudo cerrar el turno.');
        return;
      }
      const closed = data.shift as CashShift;
      onCashUpdated(shifts.map((s) => (s.id === closed.id ? closed : s)), expenses);
      setCountedAmount('');
      setCloseNotes('');
      onNotify('Turno cerrado y arqueo guardado.');
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/cash/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: Math.max(1, Number(expAmount) || 0),
          category: expCategory,
          description: expDesc.trim(),
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.expense) {
        onNotify(data.error || 'No se pudo registrar el egreso.');
        return;
      }
      onCashUpdated(shifts, [data.expense as CashExpense, ...expenses]);
      setExpAmount('');
      setExpDesc('');
      onNotify('Gasto / egreso registrado.');
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/cash/expenses/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) { onSessionExpired(); return; }
      if (res.ok) {
        onCashUpdated(shifts, expenses.filter((e) => e.id !== id));
        onNotify('Gasto eliminado.');
      }
    } catch {
      onNotify('Error de conexión.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#E5B865]">Control de Caja y Turnos</h2>
        <p className="text-xs text-[#B0A695]">
          Apertura y cierre de turnos, registro de gastos/egresos y arqueo de efectivo esperado
        </p>
      </div>

      {/* Active Shift / Open Shift */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-4">
          {!activeShift ? (
            <form onSubmit={handleOpenShift} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EFE4]">
                <LockOpen className="w-4 h-4 text-[#E5B865]" />
                <span>Abrir nuevo turno de caja</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#B0A695] mb-1">Base inicial en efectivo (COP)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={openingAmount}
                    onChange={(e) => setOpeningAmount(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#B0A695] mb-1">Notas (opcional)</label>
                  <input
                    type="text"
                    value={openNotes}
                    onChange={(e) => setOpenNotes(e.target.value)}
                    placeholder="Turno mañana / tarde..."
                    className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="h-10 px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-semibold text-xs cursor-pointer"
              >
                Abrir turno ahora
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                    Turno abierto
                  </span>
                  <p className="mt-1 text-xs text-[#B0A695]">
                    Abierto por {activeShift.openedByName} · {formatDateTimeCO(activeShift.openedAt)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#0D0C0A] border border-[#2A241A]">
                  <p className="text-[#B0A695]">Base</p>
                  <p className="mt-1 font-mono font-bold text-[#F5EFE4] tabular-nums">{formatCOP(activeShift.openingAmount)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#0D0C0A] border border-[#2A241A]">
                  <p className="text-[#B0A695]">Efectivo ventas</p>
                  <p className="mt-1 font-mono font-bold text-emerald-400 tabular-nums">{formatCOP(activeStats.cashSales)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#0D0C0A] border border-[#2A241A]">
                  <p className="text-[#B0A695]">Gastos / Egresos</p>
                  <p className="mt-1 font-mono font-bold text-rose-400 tabular-nums">{formatCOP(activeStats.shiftExpenses)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#D4A24C]/12 border border-[#D4A24C]/35">
                  <p className="text-[#F0CA7D]">Efectivo esperado</p>
                  <p className="mt-1 font-mono font-bold text-[#E5B865] tabular-nums">{formatCOP(activeStats.expectedCash)}</p>
                </div>
              </div>

              <form onSubmit={handleCloseShift} className="pt-3 border-t border-[#2A241A] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs text-[#B0A695] mb-1">Efectivo contado ($)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={500}
                    value={countedAmount}
                    onChange={(e) => setCountedAmount(e.target.value)}
                    placeholder={String(activeStats.expectedCash)}
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#B0A695] mb-1">Observación cierre</label>
                  <input
                    type="text"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Opcional"
                    className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs cursor-pointer"
                >
                  Cerrar turno / Arqueo
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Register Expense */}
        <form
          onSubmit={handleAddExpense}
          className="lg:col-span-5 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5EFE4]">
            <MinusCircle className="w-4 h-4 text-rose-400" />
            <span>Registrar gasto / egreso</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              min={1}
              step={100}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Monto ($)"
              className="h-10 px-3 text-sm font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
            />
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
            >
              <option value="Operación">Operación</option>
              <option value="Domicilio">Domicilio</option>
              <option value="Proveedor">Proveedor</option>
              <option value="Servicios">Servicios</option>
              <option value="Otro">Otro</option>
            </select>
          </div>
          <input
            type="text"
            required
            value={expDesc}
            onChange={(e) => setExpDesc(e.target.value)}
            placeholder="Descripción del egreso..."
            className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg bg-[#181612] hover:bg-[#2A241A] border border-[#3A3122] text-[#F5EFE4] font-semibold text-xs cursor-pointer"
          >
            Guardar egreso
          </button>
        </form>
      </div>

      {/* Recent Expenses */}
      <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#2A241A] text-sm font-semibold text-[#F5EFE4]">
          Egresos recientes ({expenses.length})
        </div>
        <table className="w-full text-left border-collapse min-w-[600px] text-xs">
          <thead>
            <tr className="border-b border-[#2A241A] text-[#B0A695]">
              <th className="py-2.5 px-4">Fecha</th>
              <th className="py-2.5 px-4">Categoría</th>
              <th className="py-2.5 px-4">Descripción</th>
              <th className="py-2.5 px-4">Registró</th>
              <th className="py-2.5 px-4 text-right">Monto</th>
              <th className="py-2.5 px-4" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2A241A]">
            {expenses.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#8A7F6E]">Sin egresos registrados.</td>
              </tr>
            ) : (
              expenses.slice(0, 20).map((exp) => (
                <tr key={exp.id}>
                  <td className="py-2.5 px-4 text-[#B0A695] tabular-nums">{formatDateTimeCO(exp.createdAt)}</td>
                  <td className="py-2.5 px-4 text-[#C8BFA9]">{exp.category}</td>
                  <td className="py-2.5 px-4 text-[#F5EFE4]">{exp.description}</td>
                  <td className="py-2.5 px-4 text-[#B0A695]">{exp.createdByName}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-rose-400 font-semibold tabular-nums">{formatCOP(exp.amount)}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDeleteExpense(exp.id)}
                      className="text-[#8A7F6E] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
