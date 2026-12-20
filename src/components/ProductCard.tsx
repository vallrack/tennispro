import { useMemo, useState } from 'react';
import {
  formatCOP,
  getColorSwatch,
  getPrimaryImage,
  getProductStockLabel,
  type Product,
} from '../types/store';
import { SafeImage } from './SafeImage';
import { Tilt3DCard } from './Tilt3DCard';

interface ProductCardProps {
  product: Product;
  index?: number;
  onOpenDetail: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color?: string) => void;
}

export function ProductCard({ product, index = 0, onOpenDetail, onAddToCart }: ProductCardProps) {
  const stockLabel = getProductStockLabel(product);
  const availableSizes = useMemo(
    () => product.sizes.filter((s) => s.active && s.stock > 0),
    [product.sizes]
  );

  const [selectedSize, setSelectedSize] = useState<string>(() => availableSizes[0]?.size || '');
  const [selectedColor, setSelectedColor] = useState<string>(() => product.colors?.[0] || '');

  const effectiveSelectedColor = useMemo(() => {
    const list = product.colors || [];
    if (list.length === 0) return '';
    if (selectedColor && list.includes(selectedColor)) return selectedColor;
    return list[0] || '';
  }, [product.colors, selectedColor]);

  const effectiveSelectedSize = useMemo(() => {
    const stillValid = product.sizes.find(
      (s) => s.size === selectedSize && s.active && s.stock > 0
    );
    if (stillValid) return selectedSize;
    return availableSizes[0]?.size || '';
  }, [product.sizes, selectedSize, availableSizes]);

  const hasDiscount =
    product.compareAtPrice !== null && product.compareAtPrice > product.price;
  const isSoldOut = stockLabel === 'Agotado';

  const stockColorClass =
    stockLabel === 'Disponible'
      ? 'text-[#5FD195]'
      : stockLabel === 'Pocas unidades'
        ? 'text-[#E5B865]'
        : 'text-[#E07A70]';

  const delayMs = Math.min(index * 70, 420);

  return (
    <div className="animate-reveal-up h-full" style={{ animationDelay: `${delayMs}ms` }}>
      <Tilt3DCard
        maxTilt={6}
        lift={6}
        className="h-full rounded-xl bg-gradient-to-b from-[#171511] to-[#100F0C] border border-[#2A241A] hover:border-[#D4A24C]/65 hover:shadow-[0_26px_60px_-24px_rgba(212,162,76,0.32)] transition-colors overflow-hidden"
      >
        <article className="group flex flex-col h-full p-3.5">
          {/* Studio product image with 3D sheen */}
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="relative w-full aspect-[4/3] bg-[#0B0A08] border border-[#242018] rounded-lg overflow-hidden cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A24C]"
            aria-label={`Ver detalle de ${product.name}`}
          >
            <SafeImage
              src={getPrimaryImage(product)}
              alt={product.name}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.07]"
              containerClassName="w-full h-full"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090908]/55 via-transparent to-transparent opacity-70 group-hover:opacity-40 transition-opacity" />
            {hasDiscount && (
              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#D4A24C] text-[#090908] text-[10px] font-bold uppercase tracking-wider shadow-lg">
                Oferta
              </span>
            )}
          </button>

          {/* Luxury dark metadata */}
          <div className="pt-4 px-1 pb-1 flex flex-col flex-1">
            <div className="flex items-center justify-between gap-2 text-xs text-[#B0A695]">
              <span className="truncate">
                {product.brand}
                <span className="mx-1.5 text-[#D4A24C]/70" aria-hidden="true">·</span>
                {product.category}
              </span>
              <span className={`font-medium whitespace-nowrap shrink-0 ${stockColorClass}`}>
                {stockLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onOpenDetail(product)}
              className="mt-1.5 text-left text-base font-semibold text-[#F5EFE4] hover:text-[#E5B865] transition-colors cursor-pointer line-clamp-1"
            >
              {product.name}
            </button>

            {/* Price row */}
            <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
              <span className="text-[16px] font-semibold text-[#E5B865]">
                {formatCOP(product.price)}
              </span>
              {hasDiscount && product.compareAtPrice && (
                <span className="text-xs text-[#8A7F6E] line-through">
                  {formatCOP(product.compareAtPrice)}
                </span>
              )}
            </div>

            {product.colors && product.colors.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {product.colors.slice(0, 4).map((color) => {
                  const isColorSelected = effectiveSelectedColor === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] transition-colors cursor-pointer ${
                        isColorSelected
                          ? 'bg-[#D4A24C]/20 border-[#D4A24C] text-[#F0CA7D] font-semibold'
                          : 'bg-[#181612] border-[#2A241A] text-[#C8BFA9] hover:border-[#D4A24C]/60'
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
                {product.colors.length > 4 && (
                  <span className="text-[10px] text-[#8A7F6E]">
                    +{product.colors.length - 4}
                  </span>
                )}
              </div>
            )}

            {/* Size selector */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {product.sizes.map((sizeObj) => {
                const disabled = !sizeObj.active || sizeObj.stock <= 0;
                const isSelected = !disabled && effectiveSelectedSize === sizeObj.size;
                return (
                  <button
                    key={sizeObj.size}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedSize(sizeObj.size)}
                    title={
                      disabled
                        ? `Talla ${sizeObj.size} agotada`
                        : `Talla ${sizeObj.size} (${sizeObj.stock} disponibles)`
                    }
                    className={`min-w-[34px] h-8 px-2 text-xs font-medium rounded border transition-all tabular-nums ${
                      disabled
                        ? 'border-[#242018] text-[#5F574A] line-through cursor-not-allowed bg-transparent'
                        : isSelected
                          ? 'border-[#D4A24C] bg-[#D4A24C] text-[#090908] font-bold shadow-[0_0_16px_rgba(212,162,76,0.35)] cursor-pointer'
                          : 'border-[#332B1E] text-[#F5EFE4] hover:border-[#D4A24C] bg-[#0D0C0A] cursor-pointer'
                    }`}
                  >
                    {sizeObj.size}
                  </button>
                );
              })}
            </div>

            {/* Primary card action pinned to bottom */}
            <div className="mt-auto pt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={isSoldOut || !effectiveSelectedSize}
                onClick={() => {
                  if (effectiveSelectedSize) {
                    onAddToCart(product, effectiveSelectedSize, effectiveSelectedColor || undefined);
                  }
                }}
                className={`flex-1 h-10 px-4 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  isSoldOut || !effectiveSelectedSize
                    ? 'bg-[#181612] border border-[#2A241A] text-[#6B6253] cursor-not-allowed'
                    : 'gold-action cursor-pointer'
                }`}
              >
                {isSoldOut ? 'Sin existencias' : `Agregar talla ${effectiveSelectedSize}`}
              </button>
              <button
                type="button"
                onClick={() => onOpenDetail(product)}
                className="h-10 px-3 text-xs font-medium text-[#F5EFE4] border border-[#332B1E] bg-[#0D0C0A] rounded-md hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver
              </button>
            </div>
          </div>
        </article>
      </Tilt3DCard>
    </div>
  );
}
