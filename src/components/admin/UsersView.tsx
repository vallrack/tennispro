import { FormEvent, useState } from 'react';
import { Plus, Trash2, UserCheck, UserX } from 'lucide-react';
import {
  ROLE_LABELS,
  STAFF_ROLES,
  formatWhatsAppDisplay,
  type StaffRole,
  type StaffUser,
} from '../../types/store';

interface UsersViewProps {
  token: string;
  users: StaffUser[];
  onUsersChange: (next: StaffUser[]) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

const ROLE_BADGE: Record<StaffRole, string> = {
  super_admin: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  admin: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  cajero: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  toma_pedidos: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
};

export function UsersView({
  token,
  users,
  onUsersChange,
  onSessionExpired,
  onNotify,
}: UsersViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('cajero');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          role,
          password,
          active: true,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.user) {
        setError(data.error || 'No se pudo crear el usuario.');
        return;
      }
      onUsersChange([data.user as StaffUser, ...users]);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('cajero');
      onNotify(`Usuario "${data.user.name}" creado.`);
    } catch {
      setError('Error de conexión al crear el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: StaffUser) => {
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !u.active }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.user) {
        onNotify(data.error || 'No se pudo cambiar el estado.');
        return;
      }
      onUsersChange(users.map((item) => (item.id === u.id ? (data.user as StaffUser) : item)));
      onNotify(`${u.name} ahora está ${data.user.active ? 'activo' : 'desactivado'}.`);
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleChangeRole = async (u: StaffUser, nextRole: StaffRole) => {
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role: nextRole }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.user) {
        onNotify(data.error || 'No se pudo actualizar el rol.');
        return;
      }
      onUsersChange(users.map((item) => (item.id === u.id ? (data.user as StaffUser) : item)));
      onNotify(`Rol actualizado para ${u.name}.`);
    } catch {
      onNotify('Error de conexión.');
    }
  };

  const handleDelete = async (u: StaffUser) => {
    if (!window.confirm(`¿Eliminar definitivamente la cuenta de ${u.name}?`)) return;
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify(data.error || 'No se pudo eliminar el usuario.');
        return;
      }
      onUsersChange(users.filter((item) => item.id !== u.id));
      onNotify(`Usuario ${u.name} eliminado.`);
    } catch {
      onNotify('Error de conexión.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-amber-400">Usuarios y Empleados</h2>
        <p className="text-xs text-slate-400">
          Crea cuentas para cajeros, administradores o vendedores con permisos personalizados
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-[#0F172A] border border-slate-800 rounded-xl p-5 space-y-3.5 h-fit"
        >
          <h3 className="text-sm font-semibold text-slate-100">Nuevo empleado</h3>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre completo"
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="correo@empresa.com"
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Celular (opcional)"
            className="w-full h-10 px-3 text-sm font-mono bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
          >
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña (mín. 6 caracteres)"
            className="w-full h-10 px-3 text-sm bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500"
          />
          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Creando...' : 'Crear usuario'}</span>
          </button>
        </form>

        <div className="lg:col-span-8 bg-[#0F172A] border border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wide text-slate-400">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Rol</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-500">
                    Aún no has creado empleados. Puedes seguir operando con tu cuenta Super Admin.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-100">{u.name}</p>
                      <p className="text-slate-400">{u.email}</p>
                      {u.phone && (
                        <p className="text-[11px] font-mono text-slate-500">
                          {formatWhatsAppDisplay(u.phone)}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => void handleChangeRole(u, e.target.value as StaffRole)}
                        className={`px-2 py-1 rounded border text-[11px] font-semibold bg-transparent cursor-pointer ${ROLE_BADGE[u.role]}`}
                      >
                        {STAFF_ROLES.map((r) => (
                          <option key={r} value={r} className="bg-slate-900 text-slate-100">
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(u)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          u.active ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {u.active ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                        <span>{u.active ? 'Activo' : 'Inactivo'}</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(u)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                        aria-label={`Eliminar ${u.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
