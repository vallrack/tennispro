import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import { BRAND_LOGO_URL, DEFAULT_STORE_NAME, type AdminUser, type BackendMeta } from '../types/store';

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
        if (!res.ok) throw new Error('HTTP error');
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
      <div className="max-w-md mx-auto py-24 px-6 text-center text-sm text-[#B0A695]">
        Verificando acceso seguro...
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-16 sm:py-20">
      <div className="bg-[#12110F] border border-[#2A241A] rounded-xl p-7 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        <div className="flex items-center gap-3.5 mb-6">
          <img
            src={BRAND_LOGO_URL}
            alt={DEFAULT_STORE_NAME}
            className="w-14 h-14 rounded-lg object-cover border border-[#D4A24C]/55 shadow-[0_0_24px_rgba(212,162,76,0.2)] shrink-0"
          />
          <div>
            <p
              className="text-base font-semibold text-[#F5EFE4] leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {DEFAULT_STORE_NAME}
            </p>
            <p className="text-[11px] text-[#D4A24C] inline-flex items-center gap-1 mt-0.5">
              <Lock className="w-3 h-3" />
              <span>Acceso Sistema POS</span>
            </p>
          </div>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#F5EFE4]">
          {needsSetup ? 'Configurar administrador' : 'Panel de administración'}
        </h1>
        <p className="mt-2 text-sm text-[#B0A695] leading-relaxed">
          {needsSetup
            ? 'Crea por única vez el correo y contraseña para proteger la gestión de inventario, POS y pedidos.'
            : 'Inicia sesión con tu cuenta para gestionar tenis, stock, ventas POS, facturas y reportes en tiempo real.'}
        </p>

        {error && (
          <div className="mt-5 p-3 rounded-md bg-[#2A1412] border border-[#8C2D25]/60 text-xs text-[#F2B5AE] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {needsSetup && (
            <div>
              <label
                htmlFor="admin-name"
                className="block text-xs font-medium text-[#D6CBB8] mb-1.5"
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
                className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-medium text-[#D6CBB8] mb-1.5"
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
              placeholder="admin@terliches.com"
              className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-phone"
                className="block text-xs font-medium text-[#D6CBB8] mb-1.5"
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
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-[#D6CBB8] mb-1.5"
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
              className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-xs font-medium text-[#D6CBB8] mb-1.5"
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
                className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="gold-action w-full h-11 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting
              ? 'Verificando...'
              : needsSetup
                ? 'Crear cuenta y entrar'
                : 'Iniciar sesión'}
          </button>
        </form>

        <p className="mt-6 pt-5 border-t border-[#2A241A] text-xs text-[#B0A695]">
          Proyecto Supabase vinculado:{' '}
          <span className="font-mono text-[#E5B865]">{meta.supabaseProjectRef}</span>
        </p>
      </div>
    </div>
  );
}
