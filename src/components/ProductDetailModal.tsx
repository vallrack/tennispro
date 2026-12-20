import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import {
  formatCOP,
  getColorSwatch,
  getPrimaryImage,
  getProductStockLabel,
  type Product,
} from '../types/store';
import { SafeImage } from './SafeImage';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, size: string, quantity: number, color?: string) => void;
}

export function ProductDetailModal({
  product,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const images = useMemo(() => {
    if (!product) return [];
    if (product.images.length > 0) return product.images;
    return [{ url: getPrimaryImage(product), isPrimary: true }];
  }, [product]);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [quantity, setQuantity] = useState(1);
  const backdropMouseDownRef = useRef(false);

  useEffect(() => {
    if (!product) return;
    const primaryIndex = Math.max(
      0,
      product.images.findIndex((i) => i.isPrimary)
    );
    setActiveImageIdx(primaryIndex);
    const firstAvailable = product.sizes.find((s) => s.active && s.stock > 0);
    setSelectedSize(firstAvailable?.size || '');
    setSelectedColor(product.colors?.[0] || '');
    setQuantity(1);
  }, [product?.id]);

  const selectedSizeObj = useMemo(() => {
    if (!product) return undefined;
    return product.sizes.find((s) => s.size === selectedSize && s.active && s.stock > 0);
  }, [product, selectedSize]);

  useEffect(() => {
    if (!product) return;
    if (!selectedSizeObj) {
      const next = product.sizes.find((s) => s.active && s.stock > 0);
      setSelectedSize(next?.size || '');
      setQuantity(1);
    } else if (quantity > selectedSizeObj.stock) {
      setQuantity(selectedSizeObj.stock);
    }
  }, [product, selectedSizeObj, quantity]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const stockLabel = getProductStockLabel(product);
  const hasDiscount =
    product.compareAtPrice !== null && product.compareAtPrice > product.price;
  const currentImg = images[activeImageIdx]?.url || images[0]?.url || '';
  const maxQty = selectedSizeObj?.stock ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-0 sm:p-6"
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
      aria-label={product.name}
    >
      <div
        className="animate-modal-settle relative w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl bg-[#12110F] border border-[#2A241A] sm:rounded-xl overflow-y-auto shadow-2xl grid grid-cols-1 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle"
          className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-[#090908]/85 border border-[#332B1E] text-[#F5EFE4] flex items-center justify-center hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left: Gallery */}
        <div className="md:col-span-7 bg-[#090908] p-5 sm:p-6 flex flex-col justify-between gap-4 border-b md:border-b-0 md:border-r border-[#2A241A]">
          <div className="w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#181612] border border-[#2A241A]">
            <SafeImage
              src={currentImg}
              alt={`${product.name} - vista ${activeImageIdx + 1}`}
              className="w-full h-full object-cover"
              containerClassName="w-full h-full"
            />
          </div>

          {images.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={`${img.url}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`w-20 h-16 shrink-0 rounded-md overflow-hidden border-2 transition-colors cursor-pointer ${
                    idx === activeImageIdx
                      ? 'border-[#D4A24C]'
                      : 'border-[#2A241A] opacity-70 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={img.url}
                    alt={`${product.name} miniatura ${idx + 1}`}
                    className="w-full h-full object-cover"
                    containerClassName="w-full h-full"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="md:col-span-5 p-6 sm:p-7 flex flex-col">
          <div className="text-xs text-[#B0A695] flex items-center gap-2">
            <span>{product.brand}</span>
            <span aria-hidden="true" className="text-[#D4A24C]/60">·</span>
            <span>{product.category}</span>
            <span aria-hidden="true" className="text-[#D4A24C]/60">·</span>
            <span
              className={
                stockLabel === 'Disponible'
                  ? 'text-[#5FD195] font-medium'
                  : stockLabel === 'Pocas unidades'
                    ? 'text-[#E5B865] font-medium'
                    : 'text-[#E07A70] font-medium'
              }
            >
              {stockLabel}
            </span>
          </div>

          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#F5EFE4]">
            {product.name}
          </h2>

          <div className="mt-3 flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-semibold text-[#E5B865]">
              {formatCOP(product.price)}
            </span>
            {hasDiscount && product.compareAtPrice && (
              <span className="text-sm text-[#8A7F6E] line-through">
                {formatCOP(product.compareAtPrice)}
              </span>
            )}
          </div>

          {product.colors && product.colors.length > 0 && (
            <div className="mt-4 space-y-1.5">
              <p className="text-[11px] font-medium text-[#B0A695]">
                Color: <span className="text-[#E5B865]">{selectedColor || product.colors[0]}</span>
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {product.colors.map((color) => {
                  const isColorSelected = (selectedColor || product.colors?.[0]) === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                        isColorSelected
                          ? 'bg-[#D4A24C]/20 border-[#D4A24C] text-[#F0CA7D]'
                          : 'bg-[#181612] border-[#2A241A] text-[#EAE1D2] hover:border-[#D4A24C]/60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                        style={{ background: getColorSwatch(color) }}
                      />
                      <span>{color}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className="mt-4 text-sm leading-relaxed text-[#B0A695]">
            {product.description || 'Calzado seleccionado con disponibilidad actualizada en vivo.'}
          </p>

          <hr className="my-5 border-[#2A241A]" />

          {/* Interactive Size Selector */}
          <div>
            <div className="flex items-center justify-between text-xs mb-2.5">
              <span className="font-semibold text-[#F5EFE4]">Selecciona tu talla</span>
              {selectedSizeObj ? (
                <span className="text-[#B0A695] tabular-nums">
                  {selectedSizeObj.stock}{' '}
                  {selectedSizeObj.stock === 1 ? 'par disponible' : 'pares disponibles'}
                </span>
              ) : (
                <span className="text-[#E07A70]">Sin tallas disponibles</span>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {product.sizes.map((sizeObj) => {
                const disabled = !sizeObj.active || sizeObj.stock <= 0;
                const isSelected = !disabled && selectedSize === sizeObj.size;
                return (
                  <button
                    key={sizeObj.size}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelectedSize(sizeObj.size);
                      setQuantity(1);
                    }}
                    className={`h-11 rounded-md border text-sm font-medium transition-colors flex flex-col items-center justify-center tabular-nums ${
                      disabled
                        ? 'border-[#242018] text-[#5F574A] line-through cursor-not-allowed bg-[#0D0C0A]'
                        : isSelected
                          ? 'border-[#D4A24C] bg-[#D4A24C] text-[#090908] font-semibold cursor-pointer'
                          : 'border-[#332B1E] bg-[#181612] text-[#F5EFE4] hover:border-[#D4A24C] cursor-pointer'
                    }`}
                  >
                    <span>{sizeObj.size}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity + CTA */}
          <div className="mt-6 flex items-center gap-3">
            <div className="inline-flex items-center border border-[#332B1E] rounded-md bg-[#181612] h-11">
              <button
                type="button"
                disabled={!selectedSizeObj || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Reducir cantidad"
                className="w-10 h-full flex items-center justify-center text-[#F5EFE4] disabled:text-[#5F574A] cursor-pointer disabled:cursor-not-allowed"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums text-[#F5EFE4]">
                {quantity}
              </span>
              <button
                type="button"
                disabled={!selectedSizeObj || quantity >= maxQty}
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                aria-label="Aumentar cantidad"
                className="w-10 h-full flex items-center justify-center text-[#F5EFE4] disabled:text-[#5F574A] cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!selectedSizeObj}
              onClick={() => {
                if (selectedSizeObj) {
                  const chosenColor = selectedColor || product.colors?.[0] || undefined;
                  onAddToCart(product, selectedSizeObj.size, quantity, chosenColor);
                  onClose();
                }
              }}
              className={`flex-1 h-11 px-5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                selectedSizeObj
                  ? 'gold-action cursor-pointer'
                  : 'bg-[#181612] border border-[#2A241A] text-[#6B6253] cursor-not-allowed'
              }`}
            >
              {selectedSizeObj ? 'Agregar al carrito' : 'Agotado'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
