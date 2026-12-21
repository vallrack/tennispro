import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  ShieldCheck,
  Store,
  Upload,
  User,
} from 'lucide-react';
import {
  PERMISSION_DEFINITIONS,
  RESET_MODULES,
  formatWhatsAppDisplay,
  getDefaultPermissions,
  isValidWhatsAppNumber,
  sanitizePhoneDigits,
  type AdminUser,
  type BackendMeta,
  type ConfigurableRole,
  type ResetModuleKey,
  type RolePermissionsMatrix,
  type StoreSettings,
} from '../../types/store';

type SettingsSubTab = 'permissions' | 'reset' | 'store' | 'profile';

interface SettingsPermissionsViewProps {
  token: string;
  user: AdminUser;
  meta: BackendMeta;
  settings: StoreSettings;
  initialSubTab?: SettingsSubTab;
  onSettingsChange: (next: StoreSettings) => void;
  onUserChange: (next: AdminUser) => void;
  onDatabaseReset: (cleared: ResetModuleKey[]) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

const RESET_LABELS: Record<ResetModuleKey, { title: string; desc: string }> = {
  orders: { title: 'Pedidos y Facturas', desc: 'Elimina todos los pedidos (online y POS), facturas y reinicia secuencias.' },
  cash_shifts: { title: 'Turnos y Cierres de Caja', desc: 'Borra el historial de aperturas, cierres y arqueos.' },
  expenses: { title: 'Gastos y Egresos', desc: 'Elimina todos los egresos registrados en caja.' },
  credit_accounts: { title: 'Fiados y Abonos', desc: 'Borra cuentas corrientes y movimientos de crédito.' },
  products: { title: 'Productos / Inventario', desc: 'Elimina todo el catálogo de tenis.' },
  categories: { title: 'Categorías', desc: 'Elimina todas las categorías creadas.' },
  zones: { title: 'Sedes / Zonas', desc: 'Borra todos los puntos de venta / bodegas.' },
  audit_logs: { title: 'Auditoría', desc: 'Limpia el historial de acciones administrativas.' },
};

const CONFIG_ROLES: { key: ConfigurableRole; label: string; badge: string }[] = [
  { key: 'admin', label: 'ADMINISTRADOR', badge: 'text-sky-300 border-sky-500/40 bg-sky-500/10' },
  { key: 'cajero', label: 'CAJERO', badge: 'text-[#F0CA7D] border-[#D4A24C]/45 bg-[#D4A24C]/12' },
  { key: 'toma_pedidos', label: 'TOMA PEDIDOS', badge: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' },
];

export function SettingsPermissionsView({
  token,
  user,
  meta,
  settings,
  initialSubTab = 'permissions',
  onSettingsChange,
  onUserChange,
  onDatabaseReset,
  onSessionExpired,
  onNotify,
}: SettingsPermissionsViewProps) {
  const isSuperAdmin = user.role === 'super_admin';
  const [subTab, setSubTab] = useState<SettingsSubTab>(isSuperAdmin ? initialSubTab : 'profile');

  useEffect(() => {
    if (!isSuperAdmin && (subTab === 'permissions' || subTab === 'reset')) {
      setSubTab('profile');
    }
  }, [isSuperAdmin, subTab]);

  // Permissions state
  const [permDraft, setPermDraft] = useState<RolePermissionsMatrix>(settings.permissions);
  const [savingPerms, setSavingPerms] = useState(false);

  // Reset DB state
  const [selectedModules, setSelectedModules] = useState<ResetModuleKey[]>([]);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  // Store settings state
  const [storeName, setStoreName] = useState(settings.storeName);
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [shippingFee, setShippingFee] = useState(String(settings.shippingFee));
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(String(settings.freeShippingThreshold));
  const [autoSendInvoice, setAutoSendInvoice] = useState(settings.autoSendInvoice);
  const [heroImageUrl, setHeroImageUrl] = useState(settings.heroImageUrl || '');
  const [heroBadgeLabel, setHeroBadgeLabel] = useState(settings.heroBadgeLabel || 'Edición Oficial');
  const [uploadingHero, setUploadingHero] = useState(false);
  const heroFileRef = useRef<HTMLInputElement | null>(null);
  const [savingStore, setSavingStore] = useState(false);
  const [storeSavedMsg, setStoreSavedMsg] = useState('');
  const [storeErrorMsg, setStoreErrorMsg] = useState('');

  // Profile state
  const [profileName, setProfileName] = useState(user.name || '');
  const [profileEmail, setProfileEmail] = useState(user.email);
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [syncWhatsApp, setSyncWhatsApp] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  useEffect(() => { setPermDraft(settings.permissions); }, [settings.permissions]);
  useEffect(() => {
    setStoreName(settings.storeName);
    setWhatsappNumber(settings.whatsappNumber);
    setShippingFee(String(settings.shippingFee));
    setFreeShippingThreshold(String(settings.freeShippingThreshold));
    setAutoSendInvoice(settings.autoSendInvoice);
    setHeroImageUrl(settings.heroImageUrl || '');
    setHeroBadgeLabel(settings.heroBadgeLabel || 'Edición Oficial');
  }, [settings]);
  useEffect(() => {
    setProfileName(user.name || '');
    setProfileEmail(user.email);
    setProfilePhone(user.phone || '');
  }, [user]);

  const togglePerm = (role: ConfigurableRole, key: keyof RolePermissionsMatrix['admin']) => {
    setPermDraft((prev) => ({
      ...prev,
      [role]: { ...prev[role], [key]: !prev[role][key] },
    }));
  };

  const handleSavePermissions = async () => {
    setSavingPerms(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ permissions: permDraft }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.settings) {
        onNotify(data.error || 'No se pudieron guardar los permisos.');
        return;
      }
      onSettingsChange(data.settings as StoreSettings);
      onNotify('Matriz de permisos guardada.');
    } catch {
      onNotify('Error de conexión.');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleResetDb = async (e: FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (selectedModules.length === 0) {
      setResetError('Selecciona al menos un módulo para reiniciar.');
      return;
    }
    if (resetConfirmText.trim().toUpperCase() !== 'REINICIAR') {
      setResetError('Escribe exactamente REINICIAR para confirmar.');
      return;
    }
    setResetting(true);
    try {
      const res = await fetch('/api/admin/system/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          modules: selectedModules,
          currentPassword: resetPassword,
          confirmText: resetConfirmText.trim(),
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error || 'No se pudo reiniciar los módulos seleccionados.');
        return;
      }
      setSelectedModules([]);
      setResetPassword('');
      setResetConfirmText('');
      onDatabaseReset((data.cleared as ResetModuleKey[]) || selectedModules);
      onNotify('Tablas seleccionadas reiniciadas correctamente.');
    } catch {
      setResetError('Error de conexión.');
    } finally {
      setResetting(false);
    }
  };

  const handleUploadHeroImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setStoreErrorMsg('Solo se permiten imágenes JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setStoreErrorMsg('La imagen del Hero debe pesar máximo 4 MB.');
      return;
    }
    setUploadingHero(true);
    setStoreErrorMsg('');
    setStoreSavedMsg('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ dataUrl }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.url) {
        setStoreErrorMsg(data.error || 'No se pudo subir la imagen.');
        return;
      }
      setHeroImageUrl(data.url as string);
    } catch {
      setStoreErrorMsg('Error subiendo la imagen destacada.');
    } finally {
      setUploadingHero(false);
      if (heroFileRef.current) heroFileRef.current.value = '';
    }
  };

  const handleSaveStore = async (e: FormEvent) => {
    e.preventDefault();
    setStoreSavedMsg('');
    setStoreErrorMsg('');
    const digits = sanitizePhoneDigits(whatsappNumber);
    if (digits !== '' && !isValidWhatsAppNumber(digits)) {
      setStoreErrorMsg('Ingresa un número de WhatsApp válido (8 a 15 dígitos con código de país) o déjalo vacío.');
      return;
    }
    setSavingStore(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          storeName: storeName.trim(),
          whatsappNumber: digits,
          shippingFee: Math.max(0, Number(shippingFee) || 0),
          freeShippingThreshold: Math.max(0, Number(freeShippingThreshold) || 0),
          autoSendInvoice,
          heroImageUrl: heroImageUrl.trim(),
          heroBadgeLabel: heroBadgeLabel.trim() || 'Edición Oficial',
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.settings) {
        setStoreErrorMsg(data.error || 'No se pudo guardar.');
        return;
      }
      onSettingsChange(data.settings as StoreSettings);
      setStoreSavedMsg('Configuración guardada.');
      onNotify('Configuración de tienda actualizada.');
    } catch {
      setStoreErrorMsg('Error de conexión.');
    } finally {
      setSavingStore(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    if (newPassword && newPassword !== confirmNewPassword) {
      setProfileErr('La confirmación de la nueva contraseña no coincide.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: profileName.trim() || undefined,
          email: profileEmail.trim(),
          phone: sanitizePhoneDigits(profilePhone),
          currentPassword,
          newPassword,
          syncWhatsApp: syncWhatsApp && Boolean(sanitizePhoneDigits(profilePhone)),
        }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.user) {
        setProfileErr(data.error || 'No se pudo actualizar tu perfil.');
        return;
      }
      onUserChange(data.user as AdminUser);
      if (data.settings) onSettingsChange(data.settings as StoreSettings);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSyncWhatsApp(false);
      setProfileMsg('Perfil actualizado correctamente.');
      onNotify('Perfil actualizado.');
    } catch {
      setProfileErr('Error de conexión.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs matching screenshot 5 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#E5B865] inline-flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" />
            <span>Panel Super Admin: Permisos, Tienda y Base de Datos</span>
          </h2>
          <p className="text-xs text-[#B0A695] mt-0.5">
            Controla qué funciones puede usar cada rol, configura tu tienda/WhatsApp, perfil y reinicia tablas cuando lo necesites
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#12110F] border border-[#2A241A] rounded-xl">
          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('permissions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  subTab === 'permissions' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Permisos por Rol</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('reset')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  subTab === 'reset' ? 'bg-rose-600 text-white' : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Reiniciar Base de Datos</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSubTab('store')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'store' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Tienda / WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('profile')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'profile' ? 'bg-[#D4A24C] text-[#090908]' : 'text-[#C8BFA9] hover:bg-[#1E1B15]'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Mi Perfil</span>
          </button>
        </div>
      </div>

      {/* PERMISSIONS MATRIX */}
      {subTab === 'permissions' && isSuperAdmin && (
        <div className="bg-[#12110F] border border-[#2A241A] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2A241A] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#C8BFA9] inline-flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#E5B865]" />
              <span>
                El rol <strong className="text-[#E5B865]">Super Admin</strong> siempre conserva acceso total.
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPermDraft(getDefaultPermissions())}
                className="h-9 px-3.5 rounded-lg border border-[#3A3122] bg-[#0D0C0A] hover:border-[#D4A24C]/65 text-[#EAE1D2] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Predeterminados</span>
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() => void handleSavePermissions()}
                className="h-9 px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] text-xs font-bold cursor-pointer"
              >
                {savingPerms ? 'Guardando...' : 'Guardar Permisos'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#2A241A] text-[11px] uppercase tracking-wide text-[#B0A695]">
                  <th className="py-3.5 px-5">Función / Módulo</th>
                  {CONFIG_ROLES.map((r) => (
                    <th key={r.key} className="py-3.5 px-4 text-center">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${r.badge}`}>
                        {r.label}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A241A]">
                {PERMISSION_DEFINITIONS.map((def) => (
                  <tr key={def.key} className="hover:bg-[#181612]/60">
                    <td className="py-4 px-5">
                      <p className="text-sm font-semibold text-[#F5EFE4]">{def.label}</p>
                      <p className="text-xs text-[#B0A695] mt-0.5">{def.description}</p>
                    </td>
                    {CONFIG_ROLES.map((r) => {
                      const enabled = Boolean(permDraft[r.key]?.[def.key]);
                      return (
                        <td key={r.key} className="py-4 px-4 text-center">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={`${def.label} para ${r.label}`}
                            onClick={() => togglePerm(r.key, def.key)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                              enabled ? 'bg-emerald-500' : 'bg-[#2E271C]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                                enabled ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SELECTIVE DATABASE RESET */}
      {subTab === 'reset' && isSuperAdmin && (
        <form
          onSubmit={handleResetDb}
          className="bg-[#12110F] border border-rose-500/30 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-rose-300">
                Reinicio selectivo de Base de Datos (Acción irreversible)
              </h3>
              <p className="text-xs text-[#B0A695] mt-0.5">
                Selecciona únicamente las tablas que deseas vaciar. Las cuentas de usuarios y la configuración de la tienda se conservan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {RESET_MODULES.map((mod) => {
              const checked = selectedModules.includes(mod);
              return (
                <label
                  key={mod}
                  className={`p-3.5 rounded-lg border flex items-start gap-3 cursor-pointer transition-colors ${
                    checked
                      ? 'bg-rose-500/10 border-rose-500/50'
                      : 'bg-[#181612]/70 border-[#2A241A] hover:border-[#3A3122]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedModules((prev) =>
                        prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
                      )
                    }
                    className="mt-0.5 accent-rose-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#F5EFE4]">{RESET_LABELS[mod].title}</p>
                    <p className="text-[11px] text-[#B0A695] mt-0.5">{RESET_LABELS[mod].desc}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#2A241A]">
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">Contraseña Super Admin</label>
              <input
                type="password"
                required
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Confirma tu contraseña"
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">
                Escribe <span className="font-mono text-rose-400 font-bold">REINICIAR</span> para confirmar
              </label>
              <input
                type="text"
                required
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="REINICIAR"
                className="w-full h-10 px-3 text-sm font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
          </div>

          {resetError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {resetError}
            </p>
          )}

          <button
            type="submit"
            disabled={resetting}
            className="h-10 px-5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
          >
            {resetting ? 'Reiniciando...' : 'Ejecutar reinicio seleccionado'}
          </button>
        </form>
      )}

      {/* STORE & WHATSAPP */}
      {subTab === 'store' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveStore}
            className="lg:col-span-7 bg-[#12110F] border border-[#2A241A] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#F5EFE4]">Tienda Online y WhatsApp</h3>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">Nombre comercial</label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">WhatsApp receptor de pedidos (código país + número)</label>
              <input
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="573001234567"
                className="w-full h-10 px-3 text-sm font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#C8BFA9] mb-1">Costo de envío (COP)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={shippingFee}
                  onChange={(e) => setShippingFee(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA9] mb-1">Envío gratis desde (COP)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={freeShippingThreshold}
                  onChange={(e) => setFreeShippingThreshold(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs text-[#C8BFA9] cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={autoSendInvoice}
                onChange={(e) => setAutoSendInvoice(e.target.checked)}
                className="mt-0.5 accent-[#D4A24C]"
              />
              <span>
                Abrir envío automático de factura por WhatsApp al completar / entregar un pedido.
              </span>
            </label>

            {/* Hero Showcase ("Edición Oficial") customization */}
            <div className="pt-4 border-t border-[#2A241A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EAE1D2]">
                  <ImageIcon className="w-4 h-4 text-[#E5B865]" />
                  <span>Imagen destacada de portada (Hero)</span>
                </span>
                {heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => setHeroImageUrl('')}
                    className="text-[11px] text-[#E5B865] hover:underline cursor-pointer"
                  >
                    Restaurar predeterminada
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-xl bg-[#0D0C0A] border border-[#2A241A]">
                <div className="w-full sm:w-28 h-24 sm:h-20 rounded-lg overflow-hidden bg-[#181612] border border-[#2A241A] flex items-center justify-center shrink-0">
                  {heroImageUrl ? (
                    <img src={heroImageUrl} alt="Vista previa Hero" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[11px] text-[#8A7F6E] text-center px-2">Imagen por defecto</span>
                  )}
                </div>
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingHero}
                      onClick={() => heroFileRef.current?.click()}
                      className="h-8 px-3 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingHero ? 'Subiendo...' : 'Subir imagen'}</span>
                    </button>
                    <input
                      ref={heroFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleUploadHeroImage(e)}
                      className="hidden"
                    />
                  </div>
                  <input
                    type="url"
                    value={heroImageUrl}
                    onChange={(e) => setHeroImageUrl(e.target.value)}
                    placeholder="O pega URL pública de imagen (https://...)"
                    className="w-full h-9 px-3 text-xs bg-[#12110F] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#6E6556]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#C8BFA9] mb-1">Etiqueta superior de portada</label>
                <input
                  type="text"
                  maxLength={40}
                  value={heroBadgeLabel}
                  onChange={(e) => setHeroBadgeLabel(e.target.value)}
                  placeholder="Edición Oficial"
                  className="w-full h-9 px-3 text-xs bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
              </div>
            </div>
            {storeErrorMsg && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">{storeErrorMsg}</p>
            )}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={savingStore}
                className="h-10 px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-xs cursor-pointer"
              >
                {savingStore ? 'Guardando...' : 'Guardar configuración'}
              </button>
              {storeSavedMsg && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                  <Check className="w-3.5 h-3.5" /> {storeSavedMsg}
                </span>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 bg-[#12110F] border border-[#2A241A] rounded-xl p-6 space-y-3 h-fit text-xs text-[#B0A695]">
            <h3 className="text-base font-semibold text-[#F5EFE4]">Conexión con Supabase</h3>
            <p>
              Proyecto: <span className="font-mono text-[#E5B865]">{meta.supabaseProjectRef}</span>
            </p>
            <p>
              Estado:{' '}
              <span className="font-semibold text-[#EAE1D2]">
                {meta.storageMode === 'supabase' ? 'Supabase PostgreSQL activo' : 'Almacenamiento local temporal'}
              </span>
            </p>
            <p className="leading-relaxed pt-2 border-t border-[#2A241A]">
              Para activar todas las tablas nuevas (usuarios, turnos, egresos, fiados, sedes/zonas, recibos/QR, permisos y auditoría), ejecuta{' '}
              <span className="font-mono text-[#EAE1D2]">supabase/schema.sql</span> en el SQL Editor de tu proyecto Supabase.
            </p>
          </div>
        </div>
      )}

      {/* ADMIN PROFILE */}
      {subTab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-2xl bg-[#12110F] border border-[#2A241A] rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#F5EFE4]">Mi Perfil (Correo, Celular y Contraseña)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">Nombre visible</label>
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">Correo electrónico</label>
              <input
                type="email"
                required
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-[#C8BFA9]">Número de celular</label>
            <input
              type="tel"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
              placeholder="573001234567"
              className="w-full h-10 px-3 text-sm font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
            />
            {profilePhone && (
              <p className="text-[11px] font-mono text-emerald-400">
                {formatWhatsAppDisplay(profilePhone)}
              </p>
            )}
            <label className="inline-flex items-center gap-2 text-xs text-[#C8BFA9] cursor-pointer">
              <input
                type="checkbox"
                checked={syncWhatsApp}
                onChange={(e) => setSyncWhatsApp(e.target.checked)}
                className="accent-[#D4A24C]"
              />
              <span>Usar también como WhatsApp receptor de pedidos</span>
            </label>
          </div>

          <div className="pt-3 border-t border-[#2A241A] space-y-3">
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1">Contraseña actual (obligatoria)</label>
              <div className="relative">
                <input
                  type={showCurrentPw ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-10 pl-3 pr-10 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#B0A695] cursor-pointer"
                >
                  {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative">
                <label className="block text-xs text-[#C8BFA9] mb-1">Nueva contraseña (opc.)</label>
                <input
                  type={showNewPw ? 'text' : 'password'}
                  minLength={newPassword ? 8 : undefined}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mín. 8 caracteres"
                  className="w-full h-10 pl-3 pr-10 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-2.5 bottom-2.5 text-[#B0A695] cursor-pointer"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div>
                <label className="block text-xs text-[#C8BFA9] mb-1">Confirmar nueva clave</label>
                <input
                  type={showNewPw ? 'text' : 'password'}
                  disabled={!newPassword}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4] disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          {profileErr && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">{profileErr}</p>
          )}
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingProfile}
              className="h-10 px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-xs cursor-pointer"
            >
              {savingProfile ? 'Guardando...' : 'Guardar perfil'}
            </button>
            {profileMsg && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <Check className="w-3.5 h-3.5" /> {profileMsg}
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
