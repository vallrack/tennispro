import { useMemo, useState } from 'react';
import {
  formatCOP,
  getPrimaryImage,
  getProductStockLabel,
  type Product,
} from '../types/store';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
  onOpenDetail: (product: Product) => void;
  onAddToCart: (product: Product, size: string) => void;
}

export function ProductCard({ product, onOpenDetail, onAddToCart }: ProductCardProps) {
  const stockLabel = getProductStockLabel(product);
  const availableSizes = useMemo(
    () => product.sizes.filter((s) => s.active && s.stock > 0),
    [product.sizes]
  );

  const [selectedSize, setSelectedSize] = useState<string>(() => availableSizes[0]?.size || '');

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
      ? 'text-[#6CC48E]'
      : stockLabel === 'Pocas unidades'
        ? 'text-[#E5B865]'
        : 'text-[#E07A70]';

  return (
    <article className="group flex flex-col h-full transition-transform duration-200 ease-out hover:-translate-y-0.5">
      {/* Studio product image framed on obsidian */}
      <button
        type="button"
        onClick={() => onOpenDetail(product)}
        className="relative w-full aspect-[4/3] bg-[#EAEAE6] rounded-lg overflow-hidden border border-[#2A241A] group-hover:border-[#D4A24C]/55 transition-colors cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A24C]"
        aria-label={`Ver detalle de ${product.name}`}
      >
        <SafeImage
          src={getPrimaryImage(product)}
          alt={product.name}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          containerClassName="w-full h-full"
        />
      </button>

      {/* Clean unboxed metadata */}
      <div className="pt-4 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2 text-xs text-[#B0A695]">
          <span className="truncate">
            {product.brand}
            <span className="mx-1.5 text-[#5D5445]" aria-hidden="true">·</span>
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
          <span className="text-[15px] font-semibold text-[#E5B865]">
            {formatCOP(product.price)}
          </span>
          {hasDiscount && product.compareAtPrice && (
            <span className="text-xs text-[#8E8474] line-through">
              {formatCOP(product.compareAtPrice)}
            </span>
          )}
        </div>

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
                className={`min-w-[34px] h-8 px-2 text-xs font-medium rounded border transition-colors tabular-nums ${
                  disabled
                    ? 'border-[#242018] text-[#5D5445] line-through cursor-not-allowed bg-transparent'
                    : isSelected
                      ? 'border-[#D4A24C] bg-[#D4A24C] text-[#090908] font-semibold cursor-pointer'
                      : 'border-[#332B1E] text-[#F5EFE4] hover:border-[#D4A24C]/70 bg-[#12110F] cursor-pointer'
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
              if (effectiveSelectedSize) onAddToCart(product, effectiveSelectedSize);
            }}
            className={`flex-1 h-10 px-4 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              isSoldOut || !effectiveSelectedSize
                ? 'bg-[#1D1A15] text-[#6B6152] border border-[#2A241A] cursor-not-allowed'
                : 'gold-action cursor-pointer'
            }`}
          >
            {isSoldOut ? 'Sin existencias' : `Agregar talla ${effectiveSelectedSize}`}
          </button>
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="h-10 px-3 text-xs font-medium text-[#F5EFE4] border border-[#332B1E] rounded-md hover:border-[#D4A24C] hover:text-[#E5B865] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver
          </button>
        </div>
      </div>
    </article>
  );
}
