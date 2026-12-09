import { FormEvent, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Check,
  Database,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_CATEGORIES, DEFAULT_DISHES } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Category,
  Dish,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Review,
} from '../types';
import {
  formatDateTime,
  formatVND,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
} from '../utils/format';

interface AdminDashboardProps {
  categories: Category[];
  dishes: Dish[];
  cloudCategoriesCount: number;
  cloudDishesCount: number;
  orders: Order[];
  reviews: Review[];
}

function toAsciiSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function AdminDashboard({
  categories,
  dishes,
  cloudCategoriesCount,
  cloudDishesCount,
  orders,
  reviews,
}: AdminDashboardProps) {
  const [activeSubTab, setActiveSubTab] = useState<'orders' | 'dishes' | 'categories' | 'reviews'>(
    'orders'
  );
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Order inspection state
  const [orderFilter, setOrderFilter] = useState<string>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderItemsCache, setOrderItemsCache] = useState<Record<string, OrderItem[]>>({});

  // Dish form state
  const [editingDish, setEditingDish] = useState<Dish | null>(null);
  const [dishFormOpen, setDishFormOpen] = useState(false);
  const [dName, setDName] = useState('');
  const [dCategoryId, setDCategoryId] = useState('');
  const [dPrice, setDPrice] = useState('120000');
  const [dOriginalPrice, setDOriginalPrice] = useState('');
  const [dDesc, setDDesc] = useState('');
  const [dIngredients, setDIngredients] = useState('');
  const [dPrep, setDPrep] = useState('15');
  const [dCal, setDCal] = useState('450');
  const [dImage, setDImage] = useState('');
  const [dFeatured, setDFeatured] = useState(true);
  const [dAvailable, setDAvailable] = useState(true);
  const [savingDish, setSavingDish] = useState(false);

  // Category form state
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSort, setCatSort] = useState('5');
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  const revenueTotal = useMemo(
    () =>
      orders
        .filter((o) => o.orderStatus !== 'cancelled')
        .reduce((sum, o) => sum + o.totalAmount, 0),
    [orders]
  );

  const pendingCount = useMemo(
    () => orders.filter((o) => o.orderStatus === 'pending').length,
    [orders]
  );

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      // Step 1: commit categories first so dish security rule exists() passes
      const catBatch = writeBatch(db);
      DEFAULT_CATEGORIES.forEach((cat) => {
        catBatch.set(doc(db, 'categories', cat.id), {
          id: cat.id,
          name: cat.name,
          slug: cat.slug,
          description: cat.description || '',
          sortOrder: cat.sortOrder,
        });
      });
      await catBatch.commit();

      // Step 2: commit default dishes (preserve createdAt for dishes already in Firestore)
      const existingDishIds = new Set(
        dishes.filter((d) => d.inFirestore).map((d) => d.id)
      );
      const dishBatch = writeBatch(db);
      DEFAULT_DISHES.forEach((dish) => {
        const dishRef = doc(db, 'dishes', dish.id);
        const commonFields = {
          id: dish.id,
          name: dish.name,
          categoryId: dish.categoryId,
          categoryName: dish.categoryName,
          price: dish.price,
          ...(dish.originalPrice ? { originalPrice: dish.originalPrice } : {}),
          description: dish.description,
          ingredients: dish.ingredients,
          prepTimeMinutes: dish.prepTimeMinutes,
          calories: dish.calories,
          imageUrl: dish.imageUrl,
          isAvailable: dish.isAvailable,
          isFeatured: dish.isFeatured,
          ratingAvg: dish.ratingAvg,
          ratingCount: dish.ratingCount,
          updatedAt: serverTimestamp(),
        };

        if (existingDishIds.has(dish.id)) {
          dishBatch.update(dishRef, commonFields);
        } else {
          dishBatch.set(dishRef, {
            ...commonFields,
            createdAt: serverTimestamp(),
          });
        }
      });
      await dishBatch.commit();

      setNotice({
        type: 'ok',
        text: 'Đã đồng bộ 4 danh mục và 8 món ăn mẫu lên Cloud Firestore.',
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      try {
        handleFirestoreError(error, OperationType.WRITE, 'categories_and_dishes_seed');
      } catch {
        setNotice({
          type: 'err',
          text: `Không thể đồng bộ thực đơn mẫu (${detail}). Kiểm tra quyền quản trị hoặc tải lại trang và thử lại.`,
        });
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleUpdateOrder = async (
    order: Order,
    nextStatus: OrderStatus,
    nextPaymentStatus: PaymentStatus
  ) => {
    setNotice(null);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        orderStatus: nextStatus,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice({ type: 'ok', text: `Đã cập nhật đơn ${order.orderCode}.` });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      } catch {
        setNotice({ type: 'err', text: 'Lỗi khi cập nhật trạng thái đơn hàng.' });
      }
    }
  };

  const handleToggleExpandOrder = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (orderItemsCache[orderId]) return;
    try {
      const snap = await getDocs(collection(db, 'orders', orderId, 'items'));
      setOrderItemsCache((prev) => ({
        ...prev,
        [orderId]: snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderItem, 'id'>),
        })),
      }));
    } catch {
      setNotice({ type: 'err', text: 'Không thể tải danh sách món của đơn hàng.' });
    }
  };

  const openCreateDish = () => {
    setEditingDish(null);
    setDName('');
    setDCategoryId(categories[0]?.id || 'cat_mon_chinh');
    setDPrice('125000');
    setDOriginalPrice('');
    setDDesc('');
    setDIngredients('Nguyên liệu tươi chọn lọc, Gia vị thảo mộc');
    setDPrep('18');
    setDCal('480');
    setDImage('/src/assets/images/dish_com_suon_nuong_1796780581824.jpg');
    setDFeatured(true);
    setDAvailable(true);
    setDishFormOpen(true);
  };

  const openEditDish = (dish: Dish) => {
    setEditingDish(dish);
    setDName(dish.name);
    setDCategoryId(dish.categoryId);
    setDPrice(String(dish.price));
    setDOriginalPrice(dish.originalPrice ? String(dish.originalPrice) : '');
    setDDesc(dish.description);
    setDIngredients(dish.ingredients.join(', '));
    setDPrep(String(dish.prepTimeMinutes));
    setDCal(String(dish.calories));
    setDImage(dish.imageUrl);
    setDFeatured(dish.isFeatured);
    setDAvailable(dish.isAvailable);
    setDishFormOpen(true);
  };

  const handleSaveDish = async (e: FormEvent) => {
    e.preventDefault();
    if (cloudCategoriesCount === 0) {
      setNotice({
        type: 'err',
        text: 'Vui lòng nhấn "Đồng bộ thực đơn mẫu lên Cloud" trước để tạo danh mục trong cơ sở dữ liệu.',
      });
      return;
    }

    const cat = categories.find((c) => c.id === dCategoryId);
    if (!cat) {
      setNotice({ type: 'err', text: 'Danh mục được chọn không hợp lệ.' });
      return;
    }

    const priceNum = Math.max(1000, Number(dPrice) || 0);
    const origNum = Number(dOriginalPrice) || 0;
    const ingList = dIngredients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    setSavingDish(true);
    setNotice(null);

    try {
      const baseSlugId = `dish_${toAsciiSlug(dName) || Date.now()}`;
      const hasCollision =
        !editingDish && dishes.some((d) => d.id === baseSlugId && d.inFirestore);
      const dishId = editingDish?.id || (hasCollision ? `${baseSlugId}_${Date.now()}` : baseSlugId);
      const dishRef = doc(db, 'dishes', dishId);
      const basePayload = {
        id: dishId,
        name: dName.trim().slice(0, 100),
        categoryId: cat.id,
        categoryName: cat.name.slice(0, 50),
        price: priceNum,
        ...(origNum > 0 ? { originalPrice: origNum } : {}),
        description: dDesc.trim().slice(0, 600),
        ingredients: ingList,
        prepTimeMinutes: Math.min(240, Math.max(1, Number(dPrep) || 15)),
        calories: Math.min(5000, Math.max(0, Number(dCal) || 0)),
        imageUrl: dImage.trim().slice(0, 300),
        isAvailable: dAvailable,
        isFeatured: dFeatured,
        ratingAvg: editingDish?.ratingAvg ?? 5.0,
        ratingCount: editingDish?.ratingCount ?? 0,
        updatedAt: serverTimestamp(),
      };

      if (editingDish && editingDish.inFirestore) {
        await updateDoc(dishRef, basePayload);
      } else {
        await setDoc(dishRef, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }

      setDishFormOpen(false);
      setNotice({
        type: 'ok',
        text: editingDish ? `Đã cập nhật món ${dName}.` : `Đã thêm món ${dName} vào thực đơn.`,
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, 'dishes');
      } catch {
        setNotice({ type: 'err', text: 'Không thể lưu món ăn. Kiểm tra dữ liệu và thử lại.' });
      }
    } finally {
      setSavingDish(false);
    }
  };

  const handleToggleDishFlag = async (dish: Dish, field: 'isAvailable' | 'isFeatured') => {
    if (!dish.inFirestore) {
      setNotice({
        type: 'err',
        text: 'Món này đang ở bản xem trước. Hãy nhấn đồng bộ thực đơn mẫu lên Cloud trước.',
      });
      return;
    }
    try {
      await updateDoc(doc(db, 'dishes', dish.id), {
        [field]: !dish[field],
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `dishes/${dish.id}`);
      } catch {
        setNotice({ type: 'err', text: 'Không thể cập nhật trạng thái món ăn.' });
      }
    }
  };

  const handleDeleteDish = async (dish: Dish) => {
    if (!dish.inFirestore) return;
    try {
      await deleteDoc(doc(db, 'dishes', dish.id));
      setNotice({ type: 'ok', text: `Đã xóa món ${dish.name}.` });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `dishes/${dish.id}`);
      } catch {
        setNotice({ type: 'err', text: 'Không thể xóa món ăn.' });
      }
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = catName.trim().slice(0, 50);
    if (!cleanName) return;
    const slug = toAsciiSlug(cleanName) || `danh-muc-${Date.now()}`;
    const id = editingCat?.id || `cat_${slug.replace(/-/g, '_')}`;

    setSavingCat(true);
    setNotice(null);
    try {
      await setDoc(doc(db, 'categories', id), {
        id,
        name: cleanName,
        slug,
        description: catDesc.trim().slice(0, 200),
        sortOrder: Math.min(1000, Math.max(0, Number(catSort) || 1)),
      });
      setCatName('');
      setCatDesc('');
      setCatSort('5');
      setEditingCat(null);
      setNotice({ type: 'ok', text: `Đã lưu danh mục ${cleanName}.` });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `categories/${id}`);
      } catch {
        setNotice({ type: 'err', text: 'Không thể lưu danh mục.' });
      }
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    try {
      await deleteDoc(doc(db, 'categories', cat.id));
      setNotice({ type: 'ok', text: `Đã xóa danh mục ${cat.name}.` });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `categories/${cat.id}`);
      } catch {
        setNotice({ type: 'err', text: 'Không thể xóa danh mục.' });
      }
    }
  };

  const handleDeleteReview = async (review: Review) => {
    try {
      await deleteDoc(doc(db, 'reviews', review.id));
      setNotice({ type: 'ok', text: 'Đã gỡ đánh giá khỏi hệ thống.' });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `reviews/${review.id}`);
      } catch {
        setNotice({ type: 'err', text: 'Không thể xóa đánh giá.' });
      }
    }
  };

  const filteredOrders = orders.filter((o) =>
    orderFilter === 'all' ? true : o.orderStatus === orderFilter
  );

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Khu vực quản trị Bếp Mộc
          </p>
          <h1 className="font-display text-3xl font-semibold text-stone-900 mt-1">
            Điều hành đơn hàng & thực đơn
          </h1>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedCatalog()}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="w-4 h-4" />
          <span>
            {seeding
              ? 'Đang đồng bộ...'
              : cloudDishesCount > 0
                ? 'Khôi phục thực đơn mẫu lên Cloud'
                : 'Đồng bộ thực đơn mẫu lên Cloud'}
          </span>
        </button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <p className="text-xs text-stone-500">Doanh thu ghi nhận</p>
          <p className="font-mono text-2xl font-bold text-emerald-900 tabular-nums mt-1">
            {formatVND(revenueTotal)}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <p className="text-xs text-stone-500">Đơn chờ xác nhận</p>
          <p className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {pendingCount}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <p className="text-xs text-stone-500">Món ăn trên Cloud</p>
          <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
            {cloudDishesCount}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <p className="text-xs text-stone-500">Lượt đánh giá</p>
          <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
            {reviews.length}
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {(
          [
            { id: 'orders', label: `Đơn hàng (${orders.length})` },
            { id: 'dishes', label: `Thực đơn (${dishes.length})` },
            { id: 'categories', label: `Danh mục (${categories.length})` },
            { id: 'reviews', label: `Kiểm duyệt đánh giá (${reviews.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-stone-900 text-white'
                : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Orders */}
      {activeSubTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'pending', 'confirmed', 'preparing', 'delivering', 'completed', 'cancelled'].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderFilter(st)}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
                    orderFilter === st
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-stone-600 border-stone-200'
                  }`}
                >
                  {st === 'all' ? 'Tất cả' : ORDER_STATUS_META[st as OrderStatus].label}
                </button>
              )
            )}
          </div>

          {filteredOrders.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center bg-white border border-stone-200 rounded-xl">
              Chưa có đơn hàng nào ở trạng thái này.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const items = orderItemsCache[order.id] || [];
                const isExpanded = expandedOrderId === order.id;
                return (
                  <div
                    key={order.id}
                    className="bg-white border border-stone-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-stone-900 text-sm">
                            {order.orderCode}
                          </span>
                          <span className="text-stone-400">·</span>
                          <span className="text-stone-500">{formatDateTime(order.createdAt)}</span>
                          <span className="text-stone-400">·</span>
                          <span className="text-stone-700 font-medium">
                            {PAYMENT_METHOD_LABEL[order.paymentMethod]}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-stone-900">
                          {order.customerName} ({order.phone}) — {order.shippingAddress}
                        </p>
                        <p className="text-xs text-stone-500">
                          {order.firstItemName} ({order.itemCount} phần) · Tổng:{' '}
                          <span className="font-mono font-semibold text-emerald-900">
                            {formatVND(order.totalAmount)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <select
                          aria-label={`Trạng thái đơn ${order.orderCode}`}
                          value={order.orderStatus}
                          onChange={(e) =>
                            void handleUpdateOrder(
                              order,
                              e.target.value as OrderStatus,
                              order.paymentStatus
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-[#FAF9F7] border border-stone-200 rounded-lg"
                        >
                          {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {ORDER_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Thanh toán đơn ${order.orderCode}`}
                          value={order.paymentStatus}
                          onChange={(e) =>
                            void handleUpdateOrder(
                              order,
                              order.orderStatus,
                              e.target.value as PaymentStatus
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-[#FAF9F7] border border-stone-200 rounded-lg"
                        >
                          {(Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[]).map((ps) => (
                            <option key={ps} value={ps}>
                              {PAYMENT_STATUS_LABEL[ps].label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => void handleToggleExpandOrder(order.id)}
                          className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 rounded-lg hover:bg-emerald-100 cursor-pointer"
                        >
                          {isExpanded ? 'Ẩn món' : 'Chi tiết món'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-stone-100 space-y-2 text-xs">
                        {items.map((item) => (
                          <div key={item.id} className="flex justify-between text-stone-700">
                            <span>
                              {item.quantity}x {item.dishName}{' '}
                              {item.note ? `(${item.note})` : ''}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatVND(item.unitPrice * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Dishes CRUD */}
      {activeSubTab === 'dishes' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-stone-600">
              Quản lý món ăn, giá bán, trạng thái phục vụ và đánh dấu món nổi bật.
            </p>
            <button
              type="button"
              onClick={openCreateDish}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm món mới</span>
            </button>
          </div>

          {dishFormOpen && (
            <form
              onSubmit={handleSaveDish}
              className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                <h2 className="font-display text-lg font-semibold text-stone-900">
                  {editingDish ? `Chỉnh sửa: ${editingDish.name}` : 'Thêm món ăn mới'}
                </h2>
                <button
                  type="button"
                  onClick={() => setDishFormOpen(false)}
                  className="text-stone-400 hover:text-stone-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Tên món *</label>
                  <input
                    type="text"
                    required
                    value={dName}
                    onChange={(e) => setDName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Danh mục *</label>
                  <select
                    value={dCategoryId}
                    onChange={(e) => setDCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Giá bán (VNĐ) *</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={dPrice}
                    onChange={(e) => setDPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Giá gốc gạch ngang (tùy chọn)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={dOriginalPrice}
                    onChange={(e) => setDOriginalPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Thời gian nấu (phút)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={dPrep}
                    onChange={(e) => setDPrep(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Calo (kcal)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={dCal}
                    onChange={(e) => setDCal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Đường dẫn ảnh món ăn (local /src/assets/images/... hoặc trống để dùng thẻ minh họa)
                </label>
                <input
                  type="text"
                  value={dImage}
                  onChange={(e) => setDImage(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Thành phần (cách nhau bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={dIngredients}
                  onChange={(e) => setDIngredients(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Mô tả món ăn *</label>
                <textarea
                  rows={2}
                  required
                  value={dDesc}
                  onChange={(e) => setDDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dAvailable}
                    onChange={(e) => setDAvailable(e.target.checked)}
                  />
                  <span>Đang mở bán</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dFeatured}
                    onChange={(e) => setDFeatured(e.target.checked)}
                  />
                  <span>Đánh dấu món nổi bật</span>
                </label>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDishFormOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 bg-white border border-stone-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingDish}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingDish ? 'Đang lưu...' : 'Lưu món ăn'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-stone-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FAF9F7] border-b border-stone-200 text-xs text-stone-500 uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Món ăn</th>
                  <th className="px-4 py-3 font-medium">Danh mục</th>
                  <th className="px-4 py-3 font-medium">Giá bán</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                  <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {dishes.map((dish) => (
                  <tr key={dish.id} className="hover:bg-stone-50/60">
                    <td className="px-4 py-3 font-medium text-stone-900">
                      {dish.name}
                      {!dish.inFirestore && (
                        <span className="ml-2 text-[11px] text-amber-700 font-normal">
                          (xem trước)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600">{dish.categoryName}</td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {formatVND(dish.price)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleDishFlag(dish, 'isAvailable')}
                        className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                          dish.isAvailable
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                            : 'bg-stone-100 text-stone-500 border-stone-200'
                        }`}
                      >
                        {dish.isAvailable ? 'Đang bán' : 'Tạm hết'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditDish(dish)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-stone-700 bg-white border border-stone-200 rounded-md hover:bg-stone-100 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Sửa</span>
                      </button>
                      {dish.inFirestore && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteDish(dish)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Xóa</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Categories CRUD */}
      {activeSubTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveCategory}
            className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-semibold text-stone-900">
              {editingCat ? `Sửa danh mục: ${editingCat.name}` : 'Thêm danh mục mới'}
            </h2>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Tên danh mục *</label>
              <input
                type="text"
                required
                maxLength={50}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Ví dụ: Món Chay Thanh Đạm"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Mô tả ngắn</label>
              <input
                type="text"
                maxLength={200}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Thứ tự hiển thị</label>
              <input
                type="number"
                min={0}
                max={1000}
                value={catSort}
                onChange={(e) => setCatSort(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-stone-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              {editingCat && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatName('');
                    setCatDesc('');
                  }}
                  className="px-3.5 py-2 text-xs text-stone-600 border border-stone-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
              )}
              <button
                type="submit"
                disabled={savingCat}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {savingCat ? 'Đang lưu...' : 'Lưu danh mục'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="p-4 bg-white border border-stone-200 rounded-xl flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    {cat.name}{' '}
                    <span className="font-mono text-xs font-normal text-stone-400">
                      #{cat.sortOrder}
                    </span>
                  </p>
                  {cat.description && (
                    <p className="text-xs text-stone-500 mt-0.5">{cat.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(cat);
                      setCatName(cat.name);
                      setCatDesc(cat.description || '');
                      setCatSort(String(cat.sortOrder));
                    }}
                    className="px-2.5 py-1 text-xs text-stone-700 border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
                  >
                    Sửa
                  </button>
                  {cloudCategoriesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat)}
                      className="px-2.5 py-1 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Review Moderation */}
      {activeSubTab === 'reviews' && (
        <div className="space-y-3">
          {reviews.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center bg-white border border-stone-200 rounded-xl">
              Chưa có đánh giá nào từ khách hàng.
            </p>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-4 bg-white border border-stone-200 rounded-xl flex items-start justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs text-stone-500">
                    <span className="font-semibold text-stone-900">{rev.userName}</span> ·{' '}
                    {rev.dishName} · {rev.rating}/5 sao · {formatDateTime(rev.createdAt)}
                  </p>
                  <p className="text-sm text-stone-700">{rev.comment}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteReview(rev)}
                  className="px-3 py-1.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 shrink-0 cursor-pointer"
                >
                  Gỡ bỏ
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
