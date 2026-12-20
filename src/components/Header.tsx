import { ShoppingBag } from 'lucide-react';

export type AppView = 'store' | 'admin';

interface HeaderProps {
  view: AppView;
  cartCount: number;
  storeName: string;
  onNavigate: (view: AppView) => void;
  onSelectCategory: (category: string) => void;
  onOpenCart: () => void;
}

export function Header({
  view,
  cartCount,
  storeName,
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
    <header className="sticky top-0 z-40 bg-[#F8F8F6]/95 backdrop-blur-sm border-b border-[#E5E5E1]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => {
            onNavigate('store');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="text-lg font-semibold tracking-tight text-[#141414] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {storeName}
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52524E]">
          <button
            type="button"
            onClick={() => jumpToCatalog('Todas')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#141414] cursor-pointer underline-offset-4 ${
              view === 'store' ? 'hover:underline' : ''
            }`}
          >
            Catálogo
          </button>
          <button
            type="button"
            onClick={() => jumpToCatalog('Running')}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#141414] hover:underline underline-offset-4 cursor-pointer"
          >
            Running
          </button>
          <button
            type="button"
            onClick={() => jumpToCatalog('Casuales')}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#141414] hover:underline underline-offset-4 cursor-pointer"
          >
            Casuales
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#141414] underline-offset-4 cursor-pointer ${
              view === 'admin' ? 'text-[#141414] underline font-semibold' : ''
            }`}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(view === 'admin' ? 'store' : 'admin')}
            className="md:hidden text-sm font-medium text-[#52524E] hover:text-[#141414] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {view === 'admin' ? 'Tienda' : 'Admin'}
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#141414] rounded-md hover:bg-[#2A2A28] transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bolsa ({cartCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
