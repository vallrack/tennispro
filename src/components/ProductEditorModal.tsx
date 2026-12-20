import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { AlertCircle, Star, Trash2, Upload, X } from 'lucide-react';
import {
  STANDARD_COLORS,
  STANDARD_SIZES,
  getColorSwatch,
  type Category,
  type Product,
  type ProductImage,
  type ProductSize,
} from '../types/store';
import { SafeImage } from './SafeImage';

interface ProductEditorModalProps {
  product: Product | null; // null => creating new product
  categories: Category[];
  token: string;
  onCategoryCreated: (category: Category) => void;
  onClose: () => void;
  onSaved: (product: Product, isNew: boolean) => void;
  onSessionExpired?: () => void;
}

function buildInitialSizes(existing?: ProductSize[]): ProductSize[] {
  const bySize = new Map((existing || []).map((s) => [s.size, s]));
  return STANDARD_SIZES.map((size) => {
    const found = bySize.get(size);
    return found ? { ...found } : { size, stock: 0, active: false };
  });
}

export function ProductEditorModal({
  product,
  categories,
  token,
  onCategoryCreated,
  onClose,
  onSaved,
  onSessionExpired,
}: ProductEditorModalProps) {
  const isEditing = Boolean(product);
  const [name, setName] = useState(product?.name || '');
  const [brand, setBrand] = useState(product?.brand || '');
  const [category, setCategory] = useState<string>(product?.category || categories[0]?.name || '');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [description, setDescription] = useState(product?.description || '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [compareAtPrice, setCompareAtPrice] = useState(
    product?.compareAtPrice ? String(product.compareAtPrice) : ''
  );
  const [costPrice, setCostPrice] = useState(
    product ? String(product.costPrice ?? 0) : '0'
  );
  const [minStock, setMinStock] = useState(
    product ? String(product.minStock ?? 2) : '2'
  );
  const [active, setActive] = useState(product ? product.active : true);
  const [colors, setColors] = useState<string[]>(product?.colors || []);
  const [customColorInput, setCustomColorInput] = useState('');
  const [images, setImages] = useState<ProductImage[]>(product?.images || []);
  const [sizes, setSizes] = useState<ProductSize[]>(() => buildInitialSizes(product?.sizes));
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const backdropMouseDownRef = useRef(false);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
      reader.readAsDataURL(file);
    });

  const uploadSingleFile = async (file: File): Promise<string> => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Solo se permiten imágenes JPG, PNG o WEBP.');
    }
    if (file.size > 4 * 1024 * 1024) {
      throw new Error('Cada imagen debe pesar máximo 4 MB.');
    }
    const dataUrl = await readFileAsDataUrl(file);
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dataUrl }),
    });
    const data = await res.json();
    if (res.status === 401) {
      onSessionExpired?.();
      throw new Error('Tu sesión expiró. Inicia sesión nuevamente.');
    }
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Error subiendo la imagen.');
    }
    return data.url as string;
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadSingleFile(file);
        uploadedUrls.push(url);
      }
      setImages((prev) => {
        const hasPrimary = prev.some((i) => i.isPrimary);
        const added: ProductImage[] = uploadedUrls.map((url, idx) => ({
          url,
          isPrimary: !hasPrimary && idx === 0,
        }));
        return [...prev, ...added];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || replaceIndex === null) return;
    setError('');
    setUploading(true);
    try {
      const url = await uploadSingleFile(file);
      setImages((prev) =>
        prev.map((img, idx) => (idx === replaceIndex ? { ...img, url } : img))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reemplazar la imagen.');
    } finally {
      setUploading(false);
      setReplaceIndex(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://') && !trimmed.startsWith('/')) {
      setError('Ingresa una URL válida que empiece por https://');
      return;
    }
    setError('');
    setImages((prev) => [...prev, { url: trimmed, isPrimary: prev.length === 0 }]);
    setImageUrlInput('');
  };

  const setPrimaryImage = (idx: number) => {
    setImages((prev) => prev.map((img, i) => ({ ...img, isPrimary: i === idx })));
  };

  const removeImage = (idx: number) => {
    setImages((prev) => {
      const filtered = prev.filter((_, i) => i !== idx);
      if (filtered.length > 0 && !filtered.some((i) => i.isPrimary)) {
        filtered[0] = { ...filtered[0], isPrimary: true };
      }
      return filtered;
    });
  };

  const toggleColor = (colorName: string) => {
    setColors((prev) => {
      const exists = prev.some((c) => c.toLowerCase() === colorName.toLowerCase());
      if (exists) {
        return prev.filter((c) => c.toLowerCase() !== colorName.toLowerCase());
      }
      if (prev.length >= 12) return prev;
      return [...prev, colorName];
    });
  };

  const handleAddCustomColor = () => {
    const trimmed = customColorInput.trim();
    if (!trimmed) return;
    if (!colors.some((c) => c.toLowerCase() === trimmed.toLowerCase()) && colors.length < 12) {
      setColors((prev) => [...prev, trimmed]);
    }
    setCustomColorInput('');
  };

  const toggleSizeActive = (size: string) => {
    setSizes((prev) =>
      prev.map((s) => (s.size === size ? { ...s, active: !s.active } : s))
    );
  };

  const updateSizeStock = (size: string, val: string) => {
    const parsed = Math.max(0, Math.min(9999, parseInt(val || '0', 10) || 0));
    setSizes((prev) =>
      prev.map((s) => (s.size === size ? { ...s, stock: parsed } : s))
    );
  };

  const handleCreateInlineCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) {
      setError('Escribe un nombre de categoría (mínimo 2 caracteres).');
      return;
    }
    setError('');
    setCreatingCategory(true);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.category) {
        setError(data.error || 'No se pudo crear la categoría.');
        return;
      }
      const created = data.category as Category;
      onCategoryCreated(created);
      setCategory(created.name);
      setNewCategoryName('');
    } catch {
      setError('Error de conexión al crear la categoría.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!category.trim()) {
      setError('Selecciona o crea una categoría para este producto.');
      return;
    }

    const parsedPrice = Number(price);
    const parsedCompare = compareAtPrice.trim() ? Number(compareAtPrice) : null;

    if (!Number.isFinite(parsedPrice) || parsedPrice < 1000) {
      setError('Ingresa un precio de venta válido (mínimo $1.000).');
      return;
    }
    if (parsedCompare !== null && (!Number.isFinite(parsedCompare) || parsedCompare < 1000)) {
      setError('El precio tachado de oferta no es válido.');
      return;
    }
    if (parsedCompare !== null && parsedCompare <= parsedPrice) {
      setError('El precio tachado de oferta debe ser mayor al precio actual.');
      return;
    }

    const activeSizesPayload = sizes.filter((s) => s.active || s.stock > 0);
    if (activeSizesPayload.length === 0) {
      setError('Activa al menos una talla para este producto.');
      return;
    }

    setSaving(true);
    try {
      const url = product ? `/api/admin/products/${product.id}` : '/api/admin/products';
      const method = product ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          brand: brand.trim(),
          category,
          description: description.trim(),
          price: Math.round(parsedPrice),
          compareAtPrice: parsedCompare !== null ? Math.round(parsedCompare) : null,
          costPrice: Math.max(0, Math.round(Number(costPrice) || 0)),
          minStock: Math.max(0, Math.round(Number(minStock) || 0)),
          colors,
          images,
          sizes: activeSizesPayload,
          active,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onSessionExpired?.();
        setError('Tu sesión expiró. Inicia sesión nuevamente.');
        return;
      }
      if (!res.ok || !data.product) {
        setError(data.error || 'No se pudo guardar el producto.');
        return;
      }
      onSaved(data.product as Product, !isEditing);
    } catch {
      setError('Error de conexión al guardar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-0 sm:p-6"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Editar tenis' : 'Nuevo par de tenis'}
    >
      <div
        className="animate-modal-settle w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-3xl bg-[#12110F] border border-[#2A241A] sm:rounded-xl text-[#F5EFE4] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#2A241A] flex items-center justify-between shrink-0">
          <h2 className="text-lg font-semibold text-[#F5EFE4]">
            {isEditing ? `Editar: ${product?.name}` : 'Nuevo par de tenis'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B0A695] hover:bg-[#181612] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form id="product-editor-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-md bg-[#2A1412] border border-[#8C2D25]/60 text-xs text-[#F2B5AE] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Nombre del modelo
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Nombre del modelo"
                className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Marca
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ej. Marca del fabricante"
                className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#D6CBB8]">
                Categoría
              </label>
              <select
                value={category}
                required
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              >
                <option value="">Selecciona una categoría...</option>
                {category && !categories.some((c) => c.name === category) && (
                  <option value={category}>{category}</option>
                )}
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateInlineCategory();
                    }
                  }}
                  placeholder="Crear nueva categoría..."
                  className="flex-1 h-8 px-2.5 text-xs bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
                />
                <button
                  type="button"
                  disabled={creatingCategory}
                  onClick={() => void handleCreateInlineCategory()}
                  className="h-8 px-3 text-xs font-medium border border-[#332B1E] rounded-md hover:border-[#D4A24C] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {creatingCategory ? 'Creando...' : '+ Crear'}
                </button>
              </div>
            </div>

            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2.5 text-sm text-[#F5EFE4] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#D4A24C]"
                />
                <span>Visible en la tienda pública</span>
              </label>
            </div>
          </div>

          {/* Pricing & Cost (RF-13 + Gross Margin + Min Stock Alerts) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#2A241A]">
            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Precio venta (COP)
              </label>
              <input
                type="number"
                required
                min={1000}
                step={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="359900"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Precio oferta (opc.)
              </label>
              <input
                type="number"
                min={1000}
                step={1}
                value={compareAtPrice}
                onChange={(e) => setCompareAtPrice(e.target.value)}
                placeholder="429900"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Precio costo (COP)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
                Stock mínimo (alerta)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                placeholder="2"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D6CBB8] mb-1.5">
              Descripción
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Materiales, ajuste, uso recomendado..."
              className="w-full p-3 text-sm bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C] resize-none"
            />
          </div>

          {/* Colors Classification */}
          <div className="pt-4 border-t border-[#2A241A] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#F5EFE4]">Colores</h3>
              <span className="text-[11px] text-[#B0A695]">
                {colors.length > 0 ? `${colors.length} seleccionado(s)` : 'Opcional · clasifica por color'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {STANDARD_COLORS.map((c) => {
                const selected = colors.some((x) => x.toLowerCase() === c.name.toLowerCase());
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => toggleColor(c.name)}
                    className={`h-8 px-2.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      selected
                        ? 'border-[#D4A24C] bg-[#D4A24C]/20 text-[#F0CA7D] font-semibold'
                        : 'border-[#332B1E] bg-[#090908] text-[#B0A695] hover:border-[#D4A24C]/60 hover:text-[#F5EFE4]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                      style={{ background: c.hex }}
                    />
                    <span>{c.name}</span>
                  </button>
                );
              })}
              {colors
                .filter((c) => !STANDARD_COLORS.some((sc) => sc.name.toLowerCase() === c.toLowerCase()))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleColor(custom)}
                    className="h-8 px-2.5 rounded-full border border-[#D4A24C] bg-[#D4A24C]/20 text-[#F0CA7D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                      style={{ background: getColorSwatch(custom) }}
                    />
                    <span>{custom}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
            </div>
            <div className="flex gap-2 max-w-sm">
              <input
                type="text"
                value={customColorInput}
                onChange={(e) => setCustomColorInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomColor();
                  }
                }}
                placeholder="Otro color (ej. Hueso, Titanio)..."
                className="flex-1 h-9 px-3 text-xs bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
              <button
                type="button"
                onClick={handleAddCustomColor}
                className="h-9 px-3 rounded-md border border-[#332B1E] bg-[#181612] hover:border-[#D4A24C] text-[#E5B865] text-xs font-semibold cursor-pointer"
              >
                + Color
              </button>
            </div>
          </div>

          {/* Image Management (RF-12) */}
          <div className="pt-4 border-t border-[#2A241A] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#F5EFE4]">Imágenes del producto</h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gold-action rounded-md  disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Subiendo...' : 'Subir fotos'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleFileUpload}
                className="hidden"
              />
              <input
                ref={replaceInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleReplaceFile}
                className="hidden"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="O pega una URL de imagen (https://...)"
                className="flex-1 h-9 px-3 text-xs bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded-md focus:outline-none focus:border-[#D4A24C]"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="h-9 px-3 text-xs font-medium border border-[#332B1E] rounded-md hover:border-[#D4A24C] cursor-pointer"
              >
                Agregar URL
              </button>
            </div>

            {images.length === 0 ? (
              <p className="text-xs text-[#8A7F6E] py-3">
                Aún no hay fotos cargadas para este modelo.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {images.map((img, idx) => (
                  <div
                    key={`${img.url}-${idx}`}
                    className={`rounded-lg border overflow-hidden ${
                      img.isPrimary ? 'border-[#D4A24C]' : 'border-[#2A241A]'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-[#181612]">
                      <SafeImage
                        src={img.url}
                        alt={`Foto ${idx + 1}`}
                        className="w-full h-full object-cover"
                        containerClassName="w-full h-full"
                      />
                    </div>
                    <div className="p-2 flex items-center justify-between gap-1 bg-[#12110F]">
                      <button
                        type="button"
                        onClick={() => setPrimaryImage(idx)}
                        className={`inline-flex items-center gap-1 text-xs cursor-pointer ${
                          img.isPrimary
                            ? 'text-[#F5EFE4] font-semibold'
                            : 'text-[#B0A695] hover:text-[#F5EFE4]'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            img.isPrimary ? 'fill-[#D4A24C]' : ''
                          }`}
                        />
                        <span>{img.isPrimary ? 'Principal' : 'Fijar'}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceIndex(idx);
                            replaceInputRef.current?.click();
                          }}
                          className="text-xs text-[#B0A695] hover:text-[#F5EFE4] px-1 cursor-pointer"
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          aria-label="Eliminar foto"
                          className="text-[#8A7F6E] hover:text-[#E07A70] p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sizes & Stock Matrix (RF-14) */}
          <div className="pt-4 border-t border-[#2A241A] space-y-3">
            <h3 className="text-sm font-semibold text-[#F5EFE4]">
              Tallas y stock disponible
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {sizes.map((s) => (
                <div
                  key={s.size}
                  className={`p-2.5 rounded-md border transition-colors ${
                    s.active
                      ? 'border-[#D4A24C]/45 bg-[#12110F]'
                      : 'border-[#2A241A] bg-[#0D0C0A]'
                  }`}
                >
                  <label className="flex items-center justify-between text-xs font-semibold text-[#F5EFE4] cursor-pointer mb-2">
                    <span className="tabular-nums">Talla {s.size}</span>
                    <input
                      type="checkbox"
                      checked={s.active}
                      onChange={() => toggleSizeActive(s.size)}
                      className="accent-[#D4A24C]"
                    />
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    disabled={!s.active}
                    value={s.stock}
                    onChange={(e) => updateSizeStock(s.size, e.target.value)}
                    aria-label={`Stock talla ${s.size}`}
                    className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-[#090908] border border-[#332B1E] text-[#F5EFE4] placeholder:text-[#6E6556] rounded disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
          </div>
        </form>

        <div className="px-6 py-4 border-t border-[#2A241A] bg-[#0D0C0A] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 text-xs font-semibold text-[#F5EFE4] border border-[#332B1E] rounded-md hover:border-[#D4A24C] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="product-editor-form"
            disabled={saving}
            className="h-10 px-5 text-xs font-semibold gold-action rounded-md  disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Publicar tenis'}
          </button>
        </div>
      </div>
    </div>
  );
}
