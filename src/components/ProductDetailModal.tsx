import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import {
  formatCOP,
  getPrimaryImage,
  getProductStockLabel,
  type Product,
} from '../types/store';
import { SafeImage } from './SafeImage';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, size: string, quantity: number) => void;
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
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (!product) return;
    const primaryIndex = Math.max(
      0,
      product.images.findIndex((i) => i.isPrimary)
    );
    setActiveImageIdx(primaryIndex);
    const firstAvailable = product.sizes.find((s) => s.active && s.stock > 0);
    setSelectedSize(firstAvailable?.size || '');
    setQuantity(1);
  }, [product?.id]);

  // Real-time reconciliation if stock drops while modal is open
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="animate-modal-settle relative w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl bg-[#F8F8F6] sm:rounded-xl overflow-y-auto shadow-2xl grid grid-cols-1 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle"
          className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/90 text-[#141414] flex items-center justify-center hover:bg-white transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left: Gallery */}
        <div className="md:col-span-7 bg-[#EFEFED] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#E7E7E3]">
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
                      ? 'border-[#141414]'
                      : 'border-transparent opacity-75 hover:opacity-100'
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
          <div className="text-xs text-[#61615C] flex items-center gap-2">
            <span>{product.brand}</span>
            <span aria-hidden="true">·</span>
            <span>{product.category}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                stockLabel === 'Disponible'
                  ? 'text-[#15693A] font-medium'
                  : stockLabel === 'Pocas unidades'
                    ? 'text-[#A65F00] font-medium'
                    : 'text-[#8C2D25] font-medium'
              }
            >
              {stockLabel}
            </span>
          </div>

          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#141414]">
            {product.name}
          </h2>

          <div className="mt-3 flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-semibold text-[#141414]">
              {formatCOP(product.price)}
            </span>
            {hasDiscount && product.compareAtPrice && (
              <span className="text-sm text-[#7A7A75] line-through">
                {formatCOP(product.compareAtPrice)}
              </span>
            )}
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#52524E]">
            {product.description || 'Calzado seleccionado con disponibilidad actualizada en vivo.'}
          </p>

          <hr className="my-5 border-[#E5E5E1]" />

          {/* Interactive Size Selector */}
          <div>
            <div className="flex items-center justify-between text-xs mb-2.5">
              <span className="font-semibold text-[#141414]">Selecciona tu talla</span>
              {selectedSizeObj ? (
                <span className="text-[#52524E] tabular-nums">
                  {selectedSizeObj.stock}{' '}
                  {selectedSizeObj.stock === 1 ? 'par disponible' : 'pares disponibles'}
                </span>
              ) : (
                <span className="text-[#8C2D25]">Sin tallas disponibles</span>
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
                        ? 'border-[#E5E5E1] text-[#A8A8A2] line-through cursor-not-allowed bg-[#F2F2EF]'
                        : isSelected
                          ? 'border-[#141414] bg-[#141414] text-white cursor-pointer'
                          : 'border-[#D4D4CE] bg-white text-[#141414] hover:border-[#141414] cursor-pointer'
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
            <div className="inline-flex items-center border border-[#D4D4CE] rounded-md bg-white h-11">
              <button
                type="button"
                disabled={!selectedSizeObj || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Reducir cantidad"
                className="w-10 h-full flex items-center justify-center text-[#141414] disabled:text-[#B5B5B0] cursor-pointer disabled:cursor-not-allowed"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                disabled={!selectedSizeObj || quantity >= maxQty}
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                aria-label="Aumentar cantidad"
                className="w-10 h-full flex items-center justify-center text-[#141414] disabled:text-[#B5B5B0] cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!selectedSizeObj}
              onClick={() => {
                if (selectedSizeObj) {
                  onAddToCart(product, selectedSizeObj.size, quantity);
                  onClose();
                }
              }}
              className={`flex-1 h-11 px-5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                selectedSizeObj
                  ? 'bg-[#141414] text-white hover:bg-[#2A2A28] cursor-pointer'
                  : 'bg-[#E5E5E1] text-[#7A7A75] cursor-not-allowed'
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
