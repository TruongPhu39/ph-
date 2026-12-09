import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Check,
  Clock,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { AccountView } from './components/AccountView';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { DishDetailModal } from './components/DishDetailModal';
import { DishVisual } from './components/DishVisual';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ActiveTab, Navbar } from './components/Navbar';
import { OrdersView } from './components/OrdersView';
import { ReviewsView } from './components/ReviewsView';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_DISHES,
  HERO_IMAGE_URL,
} from './data/seedCatalog';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  CartItem,
  Category,
  Dish,
  Order,
  OrderItem,
  Review,
  UserPrivateProfile,
} from './types';
import { formatDateTime, formatVND } from './utils/format';

const CART_STORAGE_KEY = 'bepmoc_cart_v1';
const PROMO_STORAGE_KEY = 'bepmoc_promo_v1';

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadInitialPromo(): string {
  try {
    return localStorage.getItem(PROMO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function MainApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('menu');
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<UserPrivateProfile | null>(null);

  const [cloudCategories, setCloudCategories] = useState<Category[]>([]);
  const [cloudDishes, setCloudDishes] = useState<Dish[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // Storefront filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>(
    'featured'
  );

  // Cart & Modals
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);
  const [promoCode, setPromoCode] = useState<string>(loadInitialPromo);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Persist cart
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(PROMO_STORAGE_KEY, promoCode);
    } catch {
      // ignore
    }
  }, [promoCode]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setProfile(null);
        setAllOrders([]);
        return;
      }

      if (currentUser.email === ADMIN_EMAIL) {
        setIsAdmin(true);
      } else {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
          setIsAdmin(adminSnap.exists());
        } catch {
          setIsAdmin(false);
        }
      }
    });
    return () => unsub();
  }, []);

  // Public categories listener
  useEffect(() => {
    const q = query(collection(db, 'categories'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setCloudCategories(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'categories');
        } catch {
          // keep fallback preview categories
        }
      }
    );
    return () => unsub();
  }, []);

  // Public dishes listener
  useEffect(() => {
    const q = query(collection(db, 'dishes'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Dish),
          id: d.id,
          inFirestore: true,
        }));
        setCloudDishes(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'dishes');
        } catch {
          // keep fallback preview dishes
        }
      }
    );
    return () => unsub();
  }, []);

  // Public reviews listener
  useEffect(() => {
    const q = query(collection(db, 'reviews'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Review, 'id'>),
        }));
        setReviews(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          // ignore transient error
        }
      }
    );
    return () => unsub();
  }, []);

  // User private profile listener
  useEffect(() => {
    if (!user) return;
    const ref = doc(db, 'users', user.uid, 'private', 'profile');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserPrivateProfile);
        } else {
          setProfile(null);
        }
      },
      () => {
        setProfile(null);
      }
    );
    return () => unsub();
  }, [user]);

  // Orders listener (all for admin, own orders for customer)
  useEffect(() => {
    if (!user) return;
    setOrdersLoading(true);
    const q = isAdmin
      ? query(collection(db, 'orders'), limit(80))
      : query(collection(db, 'orders'), where('userId', '==', user.uid), limit(50));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Order, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() ?? 0;
            const tb = b.createdAt?.toMillis?.() ?? 0;
            return tb - ta;
          });
        setAllOrders(list);
        setOrdersLoading(false);
      },
      (err) => {
        setOrdersLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          // ignore
        }
      }
    );
    return () => unsub();
  }, [user, isAdmin]);

  const categories = useMemo(
    () => (cloudCategories.length > 0 ? cloudCategories : DEFAULT_CATEGORIES),
    [cloudCategories]
  );

  const dishes = useMemo(
    () => (cloudDishes.length > 0 ? cloudDishes : DEFAULT_DISHES),
    [cloudDishes]
  );

  const myOrders = useMemo(() => {
    if (!user) return [];
    return allOrders.filter((o) => o.userId === user.uid);
  }, [allOrders, user]);

  const filteredDishes = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return dishes
      .filter((d) => (selectedCategoryId === 'all' ? true : d.categoryId === selectedCategoryId))
      .filter((d) => {
        if (!qLower) return true;
        return (
          d.name.toLowerCase().includes(qLower) ||
          d.description.toLowerCase().includes(qLower) ||
          d.categoryName.toLowerCase().includes(qLower)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.price - b.price;
        if (sortBy === 'price_desc') return b.price - a.price;
        if (sortBy === 'rating') return b.ratingAvg - a.ratingAvg;
        return Number(b.isFeatured) - Number(a.isFeatured);
      });
  }, [dishes, selectedCategoryId, searchQuery, sortBy]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Đăng nhập thành công.');
    } catch {
      showToast('Không thể hoàn tất đăng nhập Google.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    if (activeTab === 'admin') setActiveTab('menu');
    showToast('Đã đăng xuất tài khoản.');
  };

  const handleAddToCart = (dish: Dish, quantity = 1, note = '') => {
    if (!dish.isAvailable) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.dishId === dish.id);
      if (existing) {
        return prev.map((i) =>
          i.dishId === dish.id
            ? {
                ...i,
                quantity: Math.min(20, i.quantity + quantity),
                note: note || i.note,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          dishId: dish.id,
          dishName: dish.name,
          imageUrl: dish.imageUrl,
          unitPrice: dish.price,
          quantity,
          note,
        },
      ];
    });
    showToast(`Đã thêm ${dish.name} vào giỏ hàng`);
  };

  const handleUpdateCartQuantity = (dishId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.dishId === dishId
            ? { ...item, quantity: Math.min(20, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (dishId: string) => {
    setCart((prev) => prev.filter((item) => item.dishId !== dishId));
  };

  const handleReorder = (items: OrderItem[]) => {
    const mapped: CartItem[] = items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      imageUrl: item.imageUrl,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      note: item.note,
    }));
    setCart(mapped);
    setCartOpen(true);
    showToast('Đã đưa các món từ đơn cũ vào giỏ hàng.');
  };

  const handleOpenDishById = (dishId: string) => {
    const found = dishes.find((d) => d.id === dishId);
    if (found) setSelectedDish(found);
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const completedOrderIdForSelectedDish = useMemo(() => {
    if (!selectedDish || !user) return '';
    const completed = myOrders.find((o) => o.orderStatus === 'completed');
    return completed?.orderCode || '';
  }, [myOrders, selectedDish, user]);

  const scrollToMenu = () => {
    setActiveTab('menu');
    window.setTimeout(() => {
      document.getElementById('thuc-don')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-stone-900">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        isAdmin={isAdmin}
        userDisplayName={user?.displayName || user?.email || null}
      />

      <main className="flex-1">
        {activeTab === 'menu' && (
          <>
            {/* Admin preview sync reminder banner when Firestore dishes is empty */}
            {isAdmin && cloudDishes.length === 0 && (
              <div className="bg-emerald-950 text-emerald-50 px-4 py-2.5 text-xs">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Bạn đang đăng nhập với quyền Quản trị viên. Thực đơn hiện đang dùng bản xem trước — hãy vào mục Quản trị để đồng bộ lên Cloud Firestore.
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('admin')}
                    className="underline font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Mở Quản trị
                  </button>
                </div>
              </div>
            )}

            {/* Editorial Culinary Hero */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 sm:pt-12 sm:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-900">
                    Bếp Mộc Thủ Công · Giao Nóng Tận Bàn
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-stone-900 leading-[1.12]">
                    Hương vị bếp nhà, chế biến mới khi bạn vừa đặt đơn
                  </h1>
                  <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-xl">
                    Nước dùng ninh chậm 12 giờ, thịt nướng than hoa mật ong và trà ủ lạnh thảo mộc — tất cả được đóng gói giữ nhiệt và giao nhanh trong 35 phút.
                  </p>
                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    <button
                      type="button"
                      onClick={scrollToMenu}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
                    >
                      <span>Khám phá thực đơn</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="px-6 py-3 text-sm font-semibold text-stone-800 bg-white border border-stone-200 rounded-lg hover:border-stone-300 transition-colors cursor-pointer"
                    >
                      Theo dõi đơn hàng
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden bg-[#F1EFEA] border border-stone-200/80">
                    <img
                      src={HERO_IMAGE_URL}
                      alt="Mâm món đặc biệt Bếp Mộc nướng than hoa cùng nước dùng và rau thơm"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Craft Promise Strip */}
              <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-8 border-t border-stone-200/80">
                <div className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-emerald-900 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Nguyên liệu sáng sớm</p>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Tuyển chọn thịt sạch, rau thơm hữu cơ mỗi ngày.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <UtensilsCrossed className="w-5 h-5 text-emerald-900 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Nấu mới theo đơn</p>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Tùy chỉnh độ cay và ghi chú riêng cho đầu bếp.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-emerald-900 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Giao nóng 35 phút</p>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Hộp giấy kraft giữ nhiệt, theo dõi tiến trình trực tiếp.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-900 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">Thanh toán đa cổng</p>
                    <p className="text-xs text-stone-500 mt-0.5">
                      VNPay QR, Ví MoMo, Thẻ quốc tế 3DS và tiền mặt COD.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Menu Section */}
            <section
              id="thuc-don"
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-stone-200/80 space-y-8"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                    Thực đơn hôm nay
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-stone-900 mt-1">
                    Tuyển chọn món ngon Bếp Mộc
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm món ăn, nguyên liệu..."
                      className="pl-9 pr-4 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800 w-56 sm:w-64"
                    />
                  </div>
                  <select
                    aria-label="Sắp xếp thực đơn"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as 'featured' | 'price_asc' | 'price_desc' | 'rating'
                      )
                    }
                    className="px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                  >
                    <option value="featured">Món nổi bật</option>
                    <option value="rating">Đánh giá cao nhất</option>
                    <option value="price_asc">Giá: Thấp đến cao</option>
                    <option value="price_desc">Giá: Cao đến thấp</option>
                  </select>
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategoryId === 'all'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  Tất cả món ({dishes.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategoryId === cat.id
                        ? 'bg-emerald-900 text-white border-emerald-900'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {/* Dish Grid */}
              {filteredDishes.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center">
                  <p className="text-base font-semibold text-stone-900">
                    Không tìm thấy món ăn phù hợp
                  </p>
                  <p className="text-sm text-stone-500 mt-1">
                    Thử xóa từ khóa tìm kiếm hoặc chọn lại danh mục thực đơn.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                  {filteredDishes.map((dish) => (
                    <article
                      key={dish.id}
                      className="bg-white border border-stone-200/90 rounded-2xl overflow-hidden flex flex-col hover:border-stone-300 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDish(dish)}
                        className="aspect-[4/3] w-full bg-[#F1EFEA] overflow-hidden block text-left cursor-pointer"
                      >
                        <DishVisual
                          dishId={dish.id}
                          dishName={dish.name}
                          imageUrl={dish.imageUrl}
                          categoryName={dish.categoryName}
                          className="hover:scale-[1.02] transition-transform duration-300"
                        />
                      </button>

                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <p className="text-xs font-medium text-stone-500">
                            {dish.categoryName} · {dish.prepTimeMinutes} phút
                          </p>
                          <button
                            type="button"
                            onClick={() => setSelectedDish(dish)}
                            className="text-left block cursor-pointer"
                          >
                            <h3 className="font-display text-lg font-semibold text-stone-900 leading-snug hover:text-emerald-900 transition-colors">
                              {dish.name}
                            </h3>
                          </button>
                          <p className="text-sm text-stone-600 line-clamp-2 leading-relaxed">
                            {dish.description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-stone-100 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-baseline gap-2">
                              <span className="font-mono text-lg font-bold text-stone-900 tabular-nums">
                                {formatVND(dish.price)}
                              </span>
                              {dish.originalPrice && dish.originalPrice > dish.price && (
                                <span className="font-mono text-xs text-stone-400 line-through tabular-nums">
                                  {formatVND(dish.originalPrice)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedDish(dish)}
                              className="inline-flex items-center gap-1 text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
                            >
                              <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-600" />
                              <span className="font-semibold tabular-nums">
                                {dish.ratingAvg.toFixed(1)}
                              </span>
                              <span className="text-stone-400 tabular-nums">
                                ({dish.ratingCount})
                              </span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!dish.isAvailable}
                              onClick={() => handleAddToCart(dish, 1, '')}
                              className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:bg-stone-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              {dish.isAvailable ? 'Thêm vào giỏ' : 'Tạm hết món'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedDish(dish)}
                              className="py-2.5 px-3.5 text-xs font-medium text-stone-700 bg-[#FAF9F7] border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors cursor-pointer"
                            >
                              Chi tiết
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Reviews Strip */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-stone-200/80 space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                    Cảm nhận khách hàng
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 mt-1">
                    Đánh giá mới nhất
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Xem tất cả đánh giá →
                </button>
              </div>

              {reviews.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-sm text-stone-600">
                    Hãy thưởng thức món ăn và nhấn vào chi tiết từng món để để lại đánh giá thực tế đầu tiên.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('reviews')}
                    className="px-4 py-2 text-xs font-semibold text-emerald-900 bg-[#FAF9F7] border border-stone-200 rounded-lg hover:bg-stone-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Đến trang Đánh giá
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {reviews.slice(0, 3).map((rev) => (
                    <article
                      key={rev.id}
                      className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= rev.rating
                                  ? 'text-amber-600 fill-amber-600'
                                  : 'text-stone-200'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] text-stone-400">
                          {formatDateTime(rev.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm text-stone-700 line-clamp-3 leading-relaxed">
                        “{rev.comment}”
                      </p>
                      <p className="text-xs text-stone-500 pt-2 border-t border-stone-100">
                        <span className="font-semibold text-stone-900">{rev.userName}</span> ·{' '}
                        {rev.dishName}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'orders' && (
          <OrdersView
            user={user}
            orders={myOrders}
            loading={ordersLoading}
            onSignIn={() => void handleSignIn()}
            onReorder={handleReorder}
            onOpenDishReview={handleOpenDishById}
            onBrowseMenu={scrollToMenu}
          />
        )}

        {activeTab === 'reviews' && (
          <ReviewsView
            reviews={reviews}
            dishes={dishes}
            onOpenDish={(dish) => setSelectedDish(dish)}
          />
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminDashboard
            categories={categories}
            dishes={dishes}
            cloudCategoriesCount={cloudCategories.length}
            cloudDishesCount={cloudDishes.length}
            orders={allOrders}
            reviews={reviews}
          />
        )}

        {activeTab === 'account' && (
          <AccountView
            user={user}
            isAdmin={isAdmin}
            profile={profile}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onGoToOrders={() => setActiveTab('orders')}
            onGoToAdmin={() => setActiveTab('admin')}
          />
        )}
      </main>

      {/* Editorial 3-column Footer */}
      <footer className="border-t border-stone-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div className="space-y-3">
            <p className="font-display text-xl font-bold text-stone-900">Bếp Mộc</p>
            <p className="text-stone-600 leading-relaxed max-w-sm">
              Ẩm thực thủ công nấu mới mỗi ngày từ nguyên liệu tươi chọn lọc, giao nóng tận tay thực khách nội thành.
            </p>
          </div>
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Điều hướng nhanh
            </p>
            <ul className="space-y-2 text-stone-600">
              <li>
                <button
                  type="button"
                  onClick={scrollToMenu}
                  className="hover:text-emerald-900 cursor-pointer"
                >
                  Thực đơn hôm nay
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="hover:text-emerald-900 cursor-pointer"
                >
                  Theo dõi đơn hàng
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="hover:text-emerald-900 cursor-pointer"
                >
                  Đánh giá món ăn
                </button>
              </li>
            </ul>
          </div>
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Giờ phục vụ & Ưu đãi
            </p>
            <p className="text-stone-600">Mở bếp: 09:00 – 21:30 hằng ngày</p>
            <p className="text-stone-600">
              Mã giảm 20%: <span className="font-mono font-semibold text-emerald-900">BEPMOC20</span>
            </p>
            <p className="text-stone-600">
              Miễn phí vận chuyển: <span className="font-mono font-semibold text-emerald-900">FREESHIP</span>
            </p>
          </div>
        </div>
      </footer>

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        promoCode={promoCode}
        onApplyPromoCode={setPromoCode}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      {/* Dish Detail & Reviews Modal */}
      <DishDetailModal
        dish={selectedDish}
        reviews={reviews}
        user={user}
        completedOrderIdForDish={completedOrderIdForSelectedDish}
        onClose={() => setSelectedDish(null)}
        onAddToCart={handleAddToCart}
        onSignIn={() => void handleSignIn()}
      />

      {/* Checkout & Multi-Gateway Payment Modal */}
      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        items={cart}
        promoCode={promoCode}
        user={user}
        profile={profile}
        onSignIn={() => void handleSignIn()}
        onOrderSuccess={(code) => {
          setCart([]);
          setPromoCode('');
          showToast(`Đặt đơn ${code} thành công`);
        }}
        onViewOrders={() => setActiveTab('orders')}
      />

      {/* Subtle Bottom Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-stone-900 rounded-xl shadow-lg"
        >
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
