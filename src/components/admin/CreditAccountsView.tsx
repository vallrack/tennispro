import { FormEvent, useMemo, useState } from 'react';
import { CreditCard, Plus, Trash2, Wallet } from 'lucide-react';
import {
  formatCOP,
  formatDateTimeCO,
  type CreditAccount,
  type CreditTransaction,
} from '../../types/store';

interface CreditAccountsViewProps {
  token: string;
  accounts: CreditAccount[];
  transactions: CreditTransaction[];
  onCreditUpdated: (nextAccounts: CreditAccount[], nextTxs: CreditTransaction[]) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

export function CreditAccountsView({
  token,
  accounts,
  transactions,
  onCreditUpdated,
  onSessionExpired,
  onNotify,
}: CreditAccountsViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [creditLimit, setCreditLimit] = useState('0');
  const [notes, setNotes] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('efectivo');
  const [payNote, setPayNote] = useState('');
  const [busy, setBusy] = useState(false);

  const totalDebt = useMemo(
    () => accounts.reduce((sum, a) => sum + a.balance, 0),
    [accounts]
  );
  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? null;
  const accountTxs = useMemo(
    () => (selectedId ? transactions.filter((t) => t.accountId === selectedId) : []),
    [selectedId, transactions]
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          documentId: documentId.trim(),
          creditLimit: Math.max(0, Number(creditLimit) || 0),
          notes: notes.trim(),
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.account) {
        onNotify(data.error || 'No se pudo crear la cuenta.');
        return;
      }
      onCreditUpdated([data.account as CreditAccount, ...accounts], transactions);
      setCustomerName('');
      setCustomerPhone('');
      setDocumentId('');
      setCreditLimit('0');
      setNotes('');
      onNotify(`Cuenta de fiado creada para ${data.account.customerName}.`);
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/credit/${selectedAccount.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: Math.max(1, Number(payAmount) || 0),
          paymentMethod: payMethod,
          note: payNote.trim(),
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.account) {
        onNotify(data.error || 'No se pudo registrar el abono.');
        return;
      }
      const nextAccounts = accounts.map((a) =>
        a.id === selectedAccount.id ? (data.account as CreditAccount) : a
      );
      const nextTxs = data.transaction
        ? [data.transaction as CreditTransaction, ...transactions]
        : transactions;
      onCreditUpdated(nextAccounts, nextTxs);
      setPayAmount('');
      setPayNote('');
      onNotify(`Abono registrado para ${selectedAccount.customerName}.`);
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (acc: CreditAccount) => {
    if (!window.confirm(`¿Eliminar la cuenta de ${acc.customerName}?`)) return;
    try {
      const res = await fetch(`/api/admin/credit/${acc.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'No se pudo eliminar la cuenta.');
        return;
      }
      onCreditUpdated(
        accounts.filter((a) => a.id !== acc.id),
        transactions.filter((t) => t.accountId !== acc.id)
      );
      if (selectedId === acc.id) setSelectedId(null);
      onNotify('Cuenta eliminada.');
    } catch {
      onNotify('Error de conexión.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-amber-400">Fiados y Cuentas Corrientes</h2>
          <p className="text-xs text-slate-400">
            Administra clientes con crédito, ventas fiadas desde Caja POS y registro de abonos
          </p>
        </div>
        <div className="px-4 py-2 rounded-xl bg-[#0F172A] border border-slate-800 text-right">
          <p className="text-[11px] text-slate-400">Total por cobrar</p>
          <p className="text-lg font-bold font-mono text-amber-400 tabular-nums">{formatCOP(totalDebt)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create account */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-3 h-fit"
        >
          <h3 className="text-sm font-semibold text-slate-100">Nueva cuenta cliente</h3>
          <input
            type="text"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Nombre completo"
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
          />
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Celular / WhatsApp"
            className="w-full h-10 px-3 text-sm font-mono bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              placeholder="Cédula (opc.)"
              className="h-10 px-3 text-sm font-mono bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
            />
            <input
              type="number"
              min={0}
              step={10000}
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              placeholder="Cupo (0 = libre)"
              className="h-10 px-3 text-sm font-mono tabular-nums bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
            />
          </div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Nota (opcional)"
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Crear cuenta</span>
          </button>
        </form>

        {/* Accounts list & detail */}
        <div className="lg:col-span-8 space-y-4">
          {accounts.length === 0 ? (
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl py-16 text-center space-y-2">
              <CreditCard className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-200">Sin cuentas de fiado</p>
              <p className="text-xs text-slate-500">Crea una cuenta para habilitar ventas a crédito en Caja POS.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {accounts.map((acc) => {
                const pct = acc.creditLimit > 0 ? Math.min(100, (acc.balance / acc.creditLimit) * 100) : 0;
                const isSelected = selectedId === acc.id;
                return (
                  <div
                    key={acc.id}
                    onClick={() => setSelectedId(acc.id)}
                    className={`bg-[#0F172A] border rounded-xl p-4 cursor-pointer transition-colors space-y-2.5 ${
                      isSelected ? 'border-amber-500' : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-100">{acc.customerName}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {acc.customerPhone || 'Sin celular'}
                          {acc.documentId ? ` · CC ${acc.documentId}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(acc);
                        }}
                        className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-[11px] text-slate-400">Saldo pendiente</span>
                      <span className={`text-base font-bold font-mono tabular-nums ${acc.balance > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {formatCOP(acc.balance)}
                      </span>
                    </div>
                    {acc.creditLimit > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                          Cupo: {formatCOP(acc.creditLimit)}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {selectedAccount && (
            <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Wallet className="w-4 h-4 text-emerald-400" />
                <span>Movimientos y abonos — {selectedAccount.customerName}</span>
              </div>

              <form onSubmit={handlePayment} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="number"
                  required
                  min={1}
                  step={500}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Valor abono ($)"
                  className="h-9 px-3 text-xs font-mono tabular-nums bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                />
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="h-9 px-3 text-xs bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="nequi">Nequi</option>
                  <option value="transferencia">Transferencia</option>
                </select>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Referencia (opc.)"
                  className="h-9 px-3 text-xs bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Registrar abono
                </button>
              </form>

              <div className="divide-y divide-slate-800/80 text-xs max-h-60 overflow-y-auto">
                {accountTxs.length === 0 ? (
                  <p className="py-6 text-center text-slate-500">Sin movimientos registrados.</p>
                ) : (
                  accountTxs.map((tx) => (
                    <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-slate-100 font-medium">
                          {tx.type === 'abono' ? 'Abono' : 'Cargo'} · {tx.note || tx.orderNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTimeCO(tx.createdAt)} · {tx.createdByName}
                          {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          tx.type === 'abono' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {tx.type === 'abono' ? '-' : '+'}
                        {formatCOP(tx.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
