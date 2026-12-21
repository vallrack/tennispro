import { ShoppingBag } from 'lucide-react';
import { BRAND_LOGO_URL, type Category } from '../types/store';

export type AppView = 'store' | 'admin' | 'invoice';

export { BRAND_LOGO_URL };

interface HeaderProps {
  view: AppView;
  cartCount: number;
  storeName: string;
  categories: Category[];
  onNavigate: (view: AppView) => void;
  onSelectCategory: (category: string) => void;
  onOpenCart: () => void;
}

export function Header({
  view,
  cartCount,
  storeName,
  categories,
  onNavigate,
  onSelectCategory,
  onOpenCart,
}: HeaderProps) {
  const jumpToCatalog = (category: string) => {
    onNavigate('store');
    onSelectCategory(category);
    requestAnimationFrame(() => {
      document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  return (
    <header className="no-print sticky top-0 z-40 bg-[#090908]/95 backdrop-blur-sm border-b border-[#2A241A]">
      <div className="max-w-[1280px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Official logo emblem + wordmark */}
        <button
          type="button"
          onClick={() => {
            onNavigate('store');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="inline-flex items-center gap-2 sm:gap-3 min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A24C]"
        >
          <img
            src={BRAND_LOGO_URL}
            alt={storeName}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-md object-cover border border-[#D4A24C]/45 shadow-[0_0_20px_rgba(212,162,76,0.18)] shrink-0"
          />
          <span
            className="text-sm sm:text-lg font-semibold tracking-tight text-[#F5EFE4] truncate max-w-[140px] sm:max-w-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {storeName}
          </span>
        </button>

        {/* Zone 2: Navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B0A695]">
          <button
            type="button"
            onClick={() => jumpToCatalog('Todas')}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E5B865] hover:underline underline-offset-4 cursor-pointer"
          >
            Catálogo
          </button>
          {categories.slice(0, 3).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => jumpToCatalog(cat.name)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E5B865] hover:underline underline-offset-4 cursor-pointer"
            >
              {cat.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#E5B865] underline-offset-4 cursor-pointer ${
              view === 'admin' ? 'text-[#E5B865] underline font-semibold' : ''
            }`}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(view === 'admin' ? 'store' : 'admin')}
            className="md:hidden text-xs sm:text-sm font-medium text-[#B0A695] hover:text-[#E5B865] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {view === 'admin' ? 'Tienda' : 'Admin'}
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            className="gold-action inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A24C]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bolsa ({cartCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
