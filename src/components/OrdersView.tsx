import { useState } from 'react';
import { User } from 'firebase/auth';
import { collection, doc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  LogIn,
  Package,
  RotateCcw,
  Star,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Order, OrderItem } from '../types';
import {
  formatDateTime,
  formatVND,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
} from '../utils/format';
import { DishVisual } from './DishVisual';

interface OrdersViewProps {
  user: User | null;
  orders: Order[];
  loading: boolean;
  onSignIn: () => void;
  onReorder: (items: OrderItem[]) => void;
  onOpenDishReview: (dishId: string) => void;
  onBrowseMenu: () => void;
}

const PROGRESS_STEPS = [
  { key: 'pending', label: 'Chờ xác nhận' },
  { key: 'confirmed', label: 'Đã nhận đơn' },
  { key: 'preparing', label: 'Đang chế biến' },
  { key: 'delivering', label: 'Đang giao' },
  { key: 'completed', label: 'Hoàn tất' },
] as const;

export function OrdersView({
  user,
  orders,
  loading,
  onSignIn,
  onReorder,
  onOpenDishReview,
  onBrowseMenu,
}: OrdersViewProps) {
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItem[]>>({});
  const [loadingItemsId, setLoadingItemsId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>(
    'all'
  );
  const [actionError, setActionError] = useState('');

  if (!user) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center">
          <div className="w-14 h-14 rounded-full bg-[#F1EFEA] text-emerald-900 flex items-center justify-center mx-auto mb-5">
            <ClipboardList className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900">
            Theo dõi đơn hàng của bạn
          </h1>
          <p className="mt-3 text-sm sm:text-base text-stone-600 max-w-md mx-auto leading-relaxed">
            Đăng nhập bằng Google để xem lịch sử đặt món, theo dõi trạng thái giao hàng từng bước và đánh giá món ăn đã thưởng thức.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-7 inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập bằng Google</span>
          </button>
        </div>
      </section>
    );
  }

  const toggleExpand = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (orderItemsMap[orderId]) return;

    setLoadingItemsId(orderId);
    setActionError('');
    try {
      const snap = await getDocs(collection(db, 'orders', orderId, 'items'));
      const fetched: OrderItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderItem, 'id'>),
      }));
      setOrderItemsMap((prev) => ({ ...prev, [orderId]: fetched }));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.LIST, `orders/${orderId}/items`);
      } catch {
        setActionError('Không thể tải chi tiết món trong đơn hàng này.');
      }
    } finally {
      setLoadingItemsId(null);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.orderStatus !== 'pending') return;
    setCancellingId(order.id);
    setActionError('');
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        orderStatus: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      } catch {
        setActionError('Không thể hủy đơn hàng lúc này.');
      }
    } finally {
      setCancellingId(null);
    }
  };

  const handleReorderClick = async (orderId: string) => {
    let items = orderItemsMap[orderId];
    if (!items) {
      try {
        const snap = await getDocs(collection(db, 'orders', orderId, 'items'));
        items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderItem, 'id'>),
        }));
        setOrderItemsMap((prev) => ({ ...prev, [orderId]: items }));
      } catch {
        setActionError('Không thể tải lại món từ đơn hàng này.');
        return;
      }
    }
    if (items.length > 0) {
      onReorder(items);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'active') {
      return ['pending', 'confirmed', 'preparing', 'delivering'].includes(o.orderStatus);
    }
    if (statusFilter === 'completed') return o.orderStatus === 'completed';
    if (statusFilter === 'cancelled') return o.orderStatus === 'cancelled';
    return true;
  });

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Quản lý đơn hàng
          </p>
          <h1 className="font-display text-3xl font-semibold text-stone-900 mt-1">
            Đơn hàng của bạn
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'active', label: 'Đang xử lý' },
              { id: 'completed', label: 'Hoàn tất' },
              { id: 'cancelled', label: 'Đã hủy' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-white border border-stone-200 animate-pulse"
            />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#F1EFEA] text-stone-500 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="text-base font-semibold text-stone-900">Chưa có đơn hàng phù hợp</p>
            <p className="text-sm text-stone-500 mt-1">
              Khám phá thực đơn Bếp Mộc và đặt món nóng hổi giao tận nơi.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseMenu}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            Xem thực đơn
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredOrders.map((order) => {
            const meta = ORDER_STATUS_META[order.orderStatus];
            const payMeta = PAYMENT_STATUS_LABEL[order.paymentStatus];
            const isExpanded = expandedOrderId === order.id;
            const items = orderItemsMap[order.id] || [];

            return (
              <article
                key={order.id}
                className="bg-white border border-stone-200 rounded-2xl overflow-hidden"
              >
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="font-mono font-semibold text-stone-900 text-sm">
                          {order.orderCode}
                        </span>
                        <span className="text-stone-400">·</span>
                        <span className="text-stone-500">{formatDateTime(order.createdAt)}</span>
                      </div>
                      <p className="text-sm font-medium text-stone-800 mt-1.5">
                        {order.firstItemName}
                        {order.itemCount > 1 ? ` (tổng ${order.itemCount} phần món)` : ''}
                      </p>
                      <p className="text-xs text-stone-500 mt-1">
                        {PAYMENT_METHOD_LABEL[order.paymentMethod]} ·{' '}
                        <span className="font-medium text-stone-700">{payMeta.label}</span>
                      </p>
                    </div>

                    <div className="text-right space-y-1.5">
                      <span
                        className={`inline-block px-2.5 py-1 text-xs font-medium rounded-md border ${meta.tone}`}
                      >
                        {meta.label}
                      </span>
                      <p className="text-lg font-bold font-mono tabular-nums text-emerald-900">
                        {formatVND(order.totalAmount)}
                      </p>
                    </div>
                  </div>

                  {/* 5-step progress tracker */}
                  {order.orderStatus !== 'cancelled' && (
                    <div className="pt-2">
                      <div className="grid grid-cols-5 gap-2">
                        {PROGRESS_STEPS.map((st, idx) => {
                          const reached = meta.step >= idx + 1;
                          return (
                            <div key={st.key} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full ${
                                  reached ? 'bg-emerald-800' : 'bg-stone-200'
                                }`}
                              />
                              <p
                                className={`text-[11px] leading-tight ${
                                  reached ? 'text-stone-900 font-medium' : 'text-stone-400'
                                }`}
                              >
                                {st.label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleExpand(order.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:underline cursor-pointer"
                    >
                      <span>{isExpanded ? 'Thu gọn chi tiết' : 'Xem món ăn & địa chỉ'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {order.orderStatus === 'pending' && (
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => void handleCancelOrder(order)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{cancellingId === order.id ? 'Đang hủy...' : 'Hủy đơn'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleReorderClick(order.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-stone-700 bg-[#FAF9F7] border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Đặt lại đơn này</span>
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-5 sm:px-6 py-5 bg-[#FAF9F7] border-t border-stone-200 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-stone-600">
                      <div>
                        <p className="font-semibold text-stone-800 mb-1">Thông tin nhận hàng</p>
                        <p>
                          {order.customerName} · {order.phone}
                        </p>
                        <p className="mt-0.5">{order.shippingAddress}</p>
                        {order.notes && <p className="mt-0.5 text-stone-500">Ghi chú: {order.notes}</p>}
                      </div>
                      <div className="sm:text-right space-y-1">
                        <p>
                          Tạm tính:{' '}
                          <span className="font-mono tabular-nums text-stone-800">
                            {formatVND(order.subtotal)}
                          </span>
                        </p>
                        <p>
                          Giao hàng:{' '}
                          <span className="font-mono tabular-nums text-stone-800">
                            {order.shippingFee === 0 ? 'Miễn phí' : formatVND(order.shippingFee)}
                          </span>
                        </p>
                        {order.discount > 0 && (
                          <p className="text-emerald-800">
                            Giảm giá ({order.promoCode}):{' '}
                            <span className="font-mono tabular-nums">
                              -{formatVND(order.discount)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    {loadingItemsId === order.id ? (
                      <p className="text-xs text-stone-500">Đang tải danh sách món...</p>
                    ) : (
                      <div className="space-y-2.5">
                        {items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-stone-200"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-stone-200">
                                <DishVisual
                                  dishId={item.dishId}
                                  dishName={item.dishName}
                                  imageUrl={item.imageUrl}
                                  categoryName="Món ăn"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-stone-900 truncate">
                                  {item.quantity}x {item.dishName}
                                </p>
                                {item.note && (
                                  <p className="text-xs text-stone-500 truncate">{item.note}</p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              {order.orderStatus === 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDishReview(item.dishId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                                >
                                  <Star className="w-3 h-3 fill-amber-600 text-amber-600" />
                                  <span>Đánh giá</span>
                                </button>
                              )}
                              <span className="text-sm font-mono font-semibold tabular-nums text-stone-900">
                                {formatVND(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
