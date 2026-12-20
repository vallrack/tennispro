import { FormEvent, useState } from 'react';
import { LayoutGrid, Plus, Trash2 } from 'lucide-react';
import type { Order, StoreZone } from '../../types/store';

interface ZonesViewProps {
  token: string;
  zones: StoreZone[];
  orders: Order[];
  onZonesChange: (next: StoreZone[]) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

export function ZonesView({
  token,
  zones,
  orders,
  onZonesChange,
  onSessionExpired,
  onNotify,
}: ZonesViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: name.trim(), description: description.trim(), active: true }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.zone) {
        setError(data.error || 'No se pudo crear la sede/zona.');
        return;
      }
      onZonesChange([...zones, data.zone as StoreZone]);
      setName('');
      setDescription('');
      onNotify(`Sede/zona "${data.zone.name}" creada.`);
    } catch {
      setError('Error de conexión.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (z: StoreZone) => {
    try {
      const res = await fetch(`/api/admin/zones/${z.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !z.active }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (res.ok && data.zone) {
        onZonesChange(zones.map((item) => (item.id === z.id ? (data.zone as StoreZone) : item)));
      }
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleDelete = async (z: StoreZone) => {
    if (!window.confirm(`¿Eliminar "${z.name}"?`)) return;
    try {
      const res = await fetch(`/api/admin/zones/${z.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (res.ok) {
        onZonesChange(zones.filter((item) => item.id !== z.id));
        onNotify(`"${z.name}" eliminada.`);
      }
    } catch {
      onNotify('Error de conexión.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#E5B865]">Sedes / Zonas</h2>
        <p className="text-xs text-[#B0A695]">
          Organiza puntos de venta, vitrinas, stands o bodegas para asignar en Caja POS y reportes
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <h3 className="text-sm font-semibold text-[#F5EFE4]">Nueva sede / zona</h3>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Mostrador Principal, Bodega 1..."
            className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E]"
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ubicación o nota (opcional)"
            className="w-full p-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E] resize-none"
          />
          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Creando...' : 'Agregar sede / zona'}</span>
          </button>
        </form>

        <div className="lg:col-span-8">
          {zones.length === 0 ? (
            <div className="bg-[#12110F] border border-[#2A241A] rounded-xl py-16 text-center space-y-2">
              <LayoutGrid className="w-8 h-8 text-[#6E6556] mx-auto" />
              <p className="text-sm font-medium text-[#EAE1D2]">Sin sedes o zonas creadas</p>
              <p className="text-xs text-[#8A7F6E]">Agrega puntos de venta o bodegas para asignarlos al facturar.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {zones.map((z) => {
                const count = orders.filter((o) => o.zoneId === z.id && o.status !== 'Cancelado').length;
                return (
                  <div
                    key={z.id}
                    className="bg-[#12110F] border border-[#2A241A] rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#F5EFE4]">{z.name}</p>
                        <button
                          type="button"
                          onClick={() => void handleToggle(z)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                            z.active
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-[#181612] text-[#B0A695] border-[#3A3122]'
                          }`}
                        >
                          {z.active ? 'Activa' : 'Inactiva'}
                        </button>
                      </div>
                      {z.description && <p className="mt-1 text-xs text-[#B0A695]">{z.description}</p>}
                    </div>
                    <div className="pt-2 border-t border-[#2A241A] flex items-center justify-between text-xs">
                      <span className="text-[#B0A695] tabular-nums">{count} ventas asignadas</span>
                      <button
                        type="button"
                        onClick={() => void handleDelete(z)}
                        className="text-[#8A7F6E] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
