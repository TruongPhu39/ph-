import { ShoppingBag } from 'lucide-react';

export type ActiveTab = 'menu' | 'orders' | 'reviews' | 'admin' | 'account';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  cartCount: number;
  onOpenCart: () => void;
  isAdmin: boolean;
  userDisplayName: string | null;
}

export function Navbar({
  activeTab,
  onSelectTab,
  cartCount,
  onOpenCart,
  isAdmin,
  userDisplayName,
}: NavbarProps) {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'menu', label: 'Thực đơn' },
    { id: 'orders', label: 'Đơn hàng' },
    { id: 'reviews', label: 'Đánh giá' },
    ...(isAdmin ? [{ id: 'admin' as ActiveTab, label: 'Quản trị' }] : []),
    { id: 'account', label: userDisplayName ? 'Tài khoản' : 'Đăng nhập' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-[#FAF9F7]/95 backdrop-blur-sm border-b border-stone-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('menu')}
          className="font-display text-2xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Bếp Mộc
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  isActive
                    ? 'text-emerald-900 border-emerald-900 font-semibold'
                    : 'text-stone-600 border-transparent hover:text-stone-900 hover:border-stone-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Giỏ hàng</span>
            <span className="font-mono text-xs tabular-nums opacity-90">
              ({cartCount})
            </span>
          </button>
        </div>
      </div>

      {/* Mobile horizontal nav row (compact) */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden flex items-center gap-5 px-4 py-2 border-t border-stone-200/70 overflow-x-auto text-xs font-medium"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 ${
                isActive ? 'text-emerald-900 font-semibold underline underline-offset-4' : 'text-stone-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
