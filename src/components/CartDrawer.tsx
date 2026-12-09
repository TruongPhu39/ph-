import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { FREE_SHIPPING_THRESHOLD, PROMO_CODES } from '../data/seedCatalog';
import { CartItem } from '../types';
import { calculateCartTotals, formatVND } from '../utils/format';
import { DishVisual } from './DishVisual';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  promoCode: string;
  onApplyPromoCode: (code: string) => void;
  onUpdateQuantity: (dishId: string, delta: number) => void;
  onRemoveItem: (dishId: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  promoCode,
  onApplyPromoCode,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  const [promoInput, setPromoInput] = useState(promoCode);
  if (!isOpen) return null;

  const { subtotal, shippingFee, discount, totalAmount, appliedPromo, promoError } =
    calculateCartTotals(items, promoCode);
  const freeShipRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-stone-950/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Giỏ hàng trực tuyến"
        className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-stone-200 shadow-2xl"
      >
        <div className="px-6 py-5 border-b border-stone-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Giỏ hàng của bạn
            </h2>
            <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
              {items.reduce((s, i) => s + i.quantity, 0)} phần món đã chọn
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng giỏ hàng"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {items.length > 0 && (
          <div className="px-6 py-3 bg-[#F8F7F4] border-b border-stone-200">
            <div className="flex items-center justify-between text-xs text-stone-600 mb-1.5">
              <span>
                {freeShipRemaining > 0
                  ? `Thêm ${formatVND(freeShipRemaining)} để được miễn phí giao hàng`
                  : 'Đơn hàng đã đủ điều kiện miễn phí giao hàng'}
              </span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-1.5 w-full bg-stone-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-800 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-14 h-14 rounded-full bg-[#F1EFEA] text-stone-500 flex items-center justify-center mb-4">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-base font-medium text-stone-900 mb-1">
                Giỏ hàng đang trống
              </p>
              <p className="text-sm text-stone-500 max-w-xs mb-6">
                Hãy chọn những món ăn nóng hổi từ thực đơn Bếp Mộc để bắt đầu đặt đơn.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                Xem thực đơn
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.dishId}
                className="flex gap-4 pb-5 border-b border-stone-200/80 last:border-b-0"
              >
                <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 border border-stone-200 bg-[#F1EFEA]">
                  <DishVisual
                    dishId={item.dishId}
                    dishName={item.dishName}
                    imageUrl={item.imageUrl}
                    categoryName="Món ăn"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-stone-900 leading-snug">
                      {item.dishName}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.dishId)}
                      aria-label={`Xóa ${item.dishName}`}
                      className="text-stone-400 hover:text-rose-700 p-1 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {item.note && (
                    <p className="text-xs text-stone-500 mt-0.5 truncate">
                      Ghi chú: {item.note}
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-stone-200 rounded-lg bg-white">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.dishId, -1)}
                        aria-label="Giảm số lượng"
                        className="w-8 h-8 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-mono font-medium tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.dishId, 1)}
                        aria-label="Tăng số lượng"
                        className="w-8 h-8 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm font-semibold font-mono tabular-nums text-stone-900">
                      {formatVND(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-stone-200 bg-[#FAF9F7] space-y-4">
            <div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã ưu đãi (BEPMOC20)"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800 uppercase"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onApplyPromoCode(promoInput)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-900 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Áp dụng
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                <span>Mã gợi ý:</span>
                {PROMO_CODES.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => {
                      setPromoInput(p.code);
                      onApplyPromoCode(p.code);
                    }}
                    className="font-mono text-emerald-900 hover:underline cursor-pointer"
                  >
                    {p.code}
                  </button>
                ))}
              </div>
              {promoError && (
                <p className="text-xs text-rose-700 mt-1.5">{promoError}</p>
              )}
              {appliedPromo && !promoError && (
                <p className="text-xs text-emerald-800 mt-1.5">
                  Đã áp dụng mã {appliedPromo}.
                </p>
              )}
            </div>

            <div className="space-y-1.5 text-sm pt-2 border-t border-stone-200">
              <div className="flex justify-between text-stone-600">
                <span>Tạm tính</span>
                <span className="font-mono tabular-nums">{formatVND(subtotal)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Phí giao hàng</span>
                <span className="font-mono tabular-nums">
                  {shippingFee === 0 ? 'Miễn phí' : formatVND(shippingFee)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-800">
                  <span>Giảm giá ({appliedPromo})</span>
                  <span className="font-mono tabular-nums">-{formatVND(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-stone-900 pt-2 border-t border-stone-200">
                <span>Tổng thanh toán</span>
                <span className="font-mono tabular-nums text-emerald-900">
                  {formatVND(totalAmount)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3 px-6 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              Tiến hành thanh toán
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
