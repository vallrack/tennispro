import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Printer, QrCode, Upload } from 'lucide-react';
import type { ReceiptSettings, StoreSettings } from '../../types/store';
import { ThermalReceipt } from '../ThermalReceipt';

interface ReceiptsQrViewProps {
  token: string;
  settings: StoreSettings;
  onSettingsChange: (next: StoreSettings) => void;
  onSessionExpired: () => void;
  onNotify: (msg: string) => void;
}

export function ReceiptsQrView({
  token,
  settings,
  onSettingsChange,
  onSessionExpired,
  onNotify,
}: ReceiptsQrViewProps) {
  const [draft, setDraft] = useState<ReceiptSettings>(settings.receipt);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings.receipt);
  }, [settings.receipt]);

  const handleUploadLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Solo se permiten logos en JPG, PNG o WEBP.');
      return;
    }
    setUploadingLogo(true);
    setErrorMsg('');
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
        setErrorMsg(data.error || 'No se pudo subir el logo.');
        return;
      }
      setDraft((prev) => ({ ...prev, logoUrl: data.url as string }));
      setSavedMsg('');
    } catch {
      setErrorMsg('Error subiendo el logo.');
    } finally {
      setUploadingLogo(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSavedMsg('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ receipt: draft }),
      });
      if (res.status === 401) { onSessionExpired(); return; }
      const data = await res.json();
      if (!res.ok || !data.settings) {
        setErrorMsg(data.error || 'No se pudo guardar el diseño de recibo.');
        return;
      }
      onSettingsChange(data.settings as StoreSettings);
      setSavedMsg('Diseño de recibo guardado.');
      onNotify('Diseño de recibo / QR actualizado.');
    } catch {
      setErrorMsg('Error de conexión.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#E5B865]">Gestión de Recibos y Facturas</h2>
          <p className="text-xs text-[#B0A695]">
            Personaliza logo, NIT, dirección, teléfonos y código QR de validación de pago en todos los tickets
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="h-9 px-4 rounded-lg border border-[#3A3122] bg-[#12110F] hover:border-[#D4A24C] text-[#F0CA7D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Imprimir Muestra</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="no-print xl:col-span-7 bg-[#12110F] border border-[#2A241A] rounded-xl p-6 space-y-5"
        >
          {/* Logo upload */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#EAE1D2]">
              Logo del Establecimiento (para cabecera del ticket)
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3.5 rounded-xl bg-[#181612]/80 border border-[#2A241A]">
              <div className="w-24 h-16 rounded-lg bg-[#0B0A08] border border-[#2A241A] flex items-center justify-center overflow-hidden shrink-0">
                {draft.logoUrl ? (
                  <img src={draft.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-[11px] text-[#8A7F6E]">Sin logo</span>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => fileRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingLogo ? 'Subiendo...' : 'Subir Logo'}</span>
                  </button>
                  {draft.logoUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, logoUrl: '' }))}
                      className="text-xs text-rose-400 hover:underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleUploadLogo(e)}
                    className="hidden"
                  />
                </div>
                <input
                  type="url"
                  value={draft.logoUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, logoUrl: e.target.value }))}
                  placeholder="O pega la URL pública del logo (https://...)"
                  className="w-full h-9 px-3 text-xs bg-[#090908] border border-[#3A3122] rounded-lg text-[#F5EFE4] placeholder:text-[#8A7F6E]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">Nombre del Negocio</label>
              <input
                type="text"
                required
                value={draft.businessName}
                onChange={(e) => setDraft((p) => ({ ...p, businessName: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">Subtítulo / Eslogan</label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">NIT / RUT / Documento</label>
              <input
                type="text"
                value={draft.taxId}
                onChange={(e) => setDraft((p) => ({ ...p, taxId: e.target.value }))}
                placeholder="Ej: 901.234.567-8"
                className="w-full h-10 px-3 text-sm font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">Teléfonos / WhatsApp</label>
              <input
                type="text"
                value={draft.phones}
                onChange={(e) => setDraft((p) => ({ ...p, phones: e.target.value }))}
                placeholder="Ej: 300 123 4567"
                className="w-full h-10 px-3 text-sm font-mono bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#C8BFA9] mb-1.5">Dirección del Local</label>
            <input
              type="text"
              value={draft.address}
              onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
              placeholder="Ej: Calle 10 # 45-20, Centro"
              className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">Mensaje de Despedida</label>
              <input
                type="text"
                value={draft.farewellMessage}
                onChange={(e) => setDraft((p) => ({ ...p, farewellMessage: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8BFA9] mb-1.5">Nota Legal (Pie de Ticket)</label>
              <input
                type="text"
                value={draft.legalNote}
                onChange={(e) => setDraft((p) => ({ ...p, legalNote: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#0D0C0A] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
          </div>

          {/* QR Validation box */}
          <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-3">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.includeQr}
                onChange={(e) => setDraft((p) => ({ ...p, includeQr: e.target.checked }))}
                className="mt-0.5 w-4 h-4 accent-sky-400"
              />
              <div>
                <p className="text-xs font-semibold text-sky-200 inline-flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Incluir Código QR para validar estado de la factura</span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#C8BFA9]">
                  Al escanear el QR del recibo con cualquier celular, muestra al instante si la factura está{' '}
                  <strong>Pagada</strong>, <strong>Pendiente</strong> o <strong>Anulada</strong> y su detalle.
                </p>
              </div>
            </label>
            <div>
              <label className="block text-[11px] text-[#C8BFA9] mb-1">
                Dominio base del QR (dejar vacío para usar automático)
              </label>
              <input
                type="url"
                value={draft.qrBaseUrl}
                onChange={(e) => setDraft((p) => ({ ...p, qrBaseUrl: e.target.value }))}
                placeholder="https://tu-dominio.com"
                className="w-full h-9 px-3 text-xs font-mono bg-[#090908] border border-[#3A3122] rounded-lg text-[#F5EFE4]"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B865] text-[#090908] font-bold text-xs cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Diseño de Recibo'}
            </button>
            {savedMsg && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                <Check className="w-3.5 h-3.5" />
                {savedMsg}
              </span>
            )}
          </div>
        </form>

        {/* Live Thermal Preview */}
        <div className="xl:col-span-5 bg-[#12110F] border border-[#2A241A] rounded-xl p-5 space-y-4 print-only-sheet">
          <div className="no-print flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#C8BFA9]">
              Vista previa térmica
            </p>
            <div className="flex items-center gap-1 p-0.5 bg-[#0D0C0A] border border-[#3A3122] rounded-lg">
              {(['58mm', '80mm'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, printerWidth: w }))}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                    draft.printerWidth === w
                      ? 'bg-[#D4A24C] text-[#090908]'
                      : 'text-[#B0A695] hover:text-[#EAE1D2]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#090908] rounded-xl py-6 px-3 border border-[#2A241A] overflow-x-auto print-only-sheet">
            <ThermalReceipt
              receipt={draft}
              data={{
                invoiceNumber: 'FAC-MUESTRA',
                orderNumber: '#ORD-MUESTRA',
                issuedAt: new Date().toISOString(),
                paymentMethod: 'efectivo',
                paymentStatus: 'pagada',
                sellerName: 'Caja',
                zoneName: 'Vista previa',
                customerName: 'Cliente',
                items: [
                  {
                    productId: 'preview',
                    name: 'Vista previa de producto',
                    brand: draft.businessName,
                    size: '40',
                    quantity: 1,
                    unitPrice: 0,
                    image: '',
                  },
                ],
                subtotal: 0,
                shippingCost: 0,
                total: 0,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
