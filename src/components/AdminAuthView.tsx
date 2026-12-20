import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import type { AdminUser, BackendMeta } from '../types/store';

interface AdminAuthViewProps {
  onAuthenticated: (token: string, user: AdminUser, meta: BackendMeta) => void;
}

export function AdminAuthView({ onAuthenticated }: AdminAuthViewProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [meta, setMeta] = useState<BackendMeta>({
    storageMode: 'local',
    supabaseProjectRef: 'rdtmdrpfeqyszitegtrp',
    realtimeEnabled: true,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('HTTP error');
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setNeedsSetup(Boolean(data.needsSetup));
        if (data.meta) setMeta(data.meta);
      })
      .catch(() => {
        if (!active) return;
        setError('No se pudo conectar con el servidor de autenticación.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup && password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const payload = needsSetup
        ? {
            name: name.trim() || 'Super Admin',
            email: email.trim(),
            password,
            phone: phone.trim(),
          }
        : { email: email.trim(), password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'No se pudo validar el acceso.');
        return;
      }
      onAuthenticated(data.token as string, data.user as AdminUser, meta);
    } catch {
      setError('Error de conexión al intentar acceder.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingStatus) {
    return (
      <div className="max-w-md mx-auto py-24 px-6 text-center text-sm text-[#61615C]">
        Verificando acceso seguro...
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="bg-white border border-[#E5E5E1] rounded-xl p-7 sm:p-8">
        <div className="w-10 h-10 rounded-lg bg-[#F2F2EF] flex items-center justify-center text-[#141414] mb-5">
          <Lock className="w-5 h-5" />
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#141414]">
          {needsSetup ? 'Configurar administrador' : 'Panel de administración'}
        </h1>
        <p className="mt-2 text-sm text-[#52524E] leading-relaxed">
          {needsSetup
            ? 'Crea por única vez el correo y contraseña para proteger la gestión de inventario y pedidos.'
            : 'Inicia sesión con tu cuenta administradora para gestionar tenis, stock y pedidos en tiempo real.'}
        </p>

        {error && (
          <div className="mt-5 p-3 rounded-md bg-[#FDECEA] border border-[#F3C6C1] text-xs text-[#8C2D25] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {needsSetup && (
            <div>
              <label
                htmlFor="admin-name"
                className="block text-xs font-medium text-[#3A3A36] mb-1.5"
              >
                Nombre visible (opcional)
              </label>
              <input
                id="admin-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Super Admin"
                className="w-full h-10 px-3 text-sm bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-medium text-[#3A3A36] mb-1.5"
            >
              Correo electrónico
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@tutienda.com"
              className="w-full h-10 px-3 text-sm bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-phone"
                className="block text-xs font-medium text-[#3A3A36] mb-1.5"
              >
                Número de celular (opcional)
              </label>
              <input
                id="admin-phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. 573001234567"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-[#3A3A36] mb-1.5"
            >
              Contraseña
            </label>
            <input
              id="admin-password"
              type="password"
              required
              minLength={needsSetup ? 8 : 1}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsSetup ? 'Mínimo 8 caracteres' : '••••••••'}
              className="w-full h-10 px-3 text-sm bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-xs font-medium text-[#3A3A36] mb-1.5"
              >
                Confirmar contraseña
              </label>
              <input
                id="admin-password-confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la contraseña"
                className="w-full h-10 px-3 text-sm bg-[#F8F8F6] border border-[#D4D4CE] rounded-md focus:outline-none focus:bg-white focus:border-[#141414]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#141414] text-white text-sm font-semibold rounded-md hover:bg-[#2A2A28] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting
              ? 'Verificando...'
              : needsSetup
                ? 'Crear cuenta y entrar'
                : 'Iniciar sesión'}
          </button>
        </form>

        <p className="mt-6 pt-5 border-t border-[#E5E5E1] text-xs text-[#61615C]">
          Proyecto Supabase vinculado:{' '}
          <span className="font-mono text-[#141414]">{meta.supabaseProjectRef}</span>
        </p>
      </div>
    </div>
  );
}
