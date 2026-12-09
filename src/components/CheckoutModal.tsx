import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CartItem, PaymentMethod, UserPrivateProfile } from '../types';
import {
  calculateCartTotals,
  detectCardBrand,
  formatVND,
  generateDeterministicQrMatrix,
  PAYMENT_METHOD_LABEL,
  validateLuhn,
} from '../utils/format';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  promoCode: string;
  user: User | null;
  profile: UserPrivateProfile | null;
  onSignIn: () => void;
  onOrderSuccess: (orderCode: string) => void;
  onViewOrders: () => void;
}

export function CheckoutModal({
  isOpen,
  onClose,
  items,
  promoCode,
  user,
  profile,
  onSignIn,
  onOrderSuccess,
  onViewOrders,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('vnpay_qr');
  const [gatewayPhase, setGatewayPhase] = useState<'form' | 'gateway' | 'done'>('form');
  const [countdown, setCountdown] = useState(300);

  // Card payment fields
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [showOtpStep, setShowOtpStep] = useState(false);

  const [pendingOrderCode, setPendingOrderCode] = useState('');
  const [completedOrderCode, setCompletedOrderCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { subtotal, shippingFee, discount, totalAmount, appliedPromo } = useMemo(
    () => calculateCartTotals(items, promoCode),
    [items, promoCode]
  );

  const qrMatrix = useMemo(
    () =>
      generateDeterministicQrMatrix(
        `${paymentMethod}|${pendingOrderCode || 'BEPMOC'}|${totalAmount}`,
        21
      ),
    [paymentMethod, pendingOrderCode, totalAmount]
  );

  useEffect(() => {
    if (!isOpen) return;
    setCustomerName(profile?.fullName || user?.displayName || '');
    setPhone(profile?.phone || '');
    setShippingAddress(profile?.defaultAddress || '');
    setNotes('');
    setGatewayPhase('form');
    setErrorMsg('');
    setShowOtpStep(false);
    setOtpInput('');
    setCountdown(300);
    setPendingOrderCode(`BM-${String(Date.now()).slice(-6)}`);
  }, [isOpen, profile, user]);

  useEffect(() => {
    if (gatewayPhase !== 'gateway' || (paymentMethod !== 'vnpay_qr' && paymentMethod !== 'momo')) {
      return;
    }
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gatewayPhase, paymentMethod]);

  if (!isOpen) return null;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const validateDeliveryFields = (): boolean => {
    const name = customerName.trim();
    const cleanPhone = phone.replace(/\s+/g, '');
    const addr = shippingAddress.trim();
    if (name.length < 2) {
      setErrorMsg('Vui lòng nhập họ và tên người nhận.');
      return false;
    }
    if (cleanPhone.length < 8 || cleanPhone.length > 20) {
      setErrorMsg('Vui lòng nhập số điện thoại hợp lệ (từ 8 đến 20 ký tự).');
      return false;
    }
    if (addr.length < 5) {
      setErrorMsg('Vui lòng nhập địa chỉ giao hàng chi tiết (tối thiểu 5 ký tự).');
      return false;
    }
    return true;
  };

  const commitOrderToFirestore = async (
    resolvedPaymentStatus: 'paid' | 'unpaid',
    paymentRef: string
  ) => {
    if (!user) {
      onSignIn();
      return;
    }
    if (items.length === 0) return;

    setSubmitting(true);
    setErrorMsg('');

    const orderId = `order_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const orderCode = pendingOrderCode || `BM-${String(Date.now()).slice(-6)}`;
    const totalUnits = Math.min(
      100,
      Math.max(
        1,
        items.reduce((s, item) => s + item.quantity, 0)
      )
    );

    try {
      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', orderId);

      batch.set(orderRef, {
        orderCode,
        userId: user.uid,
        customerName: customerName.trim().slice(0, 100),
        phone: phone.trim().slice(0, 20),
        shippingAddress: shippingAddress.trim().slice(0, 300),
        notes: notes.trim().slice(0, 400),
        paymentMethod,
        paymentStatus: resolvedPaymentStatus,
        paymentRef: paymentRef.slice(0, 64),
        orderStatus: 'pending',
        subtotal,
        shippingFee,
        discount,
        promoCode: appliedPromo.slice(0, 32),
        totalAmount,
        itemCount: totalUnits,
        firstItemName: items[0].dishName.slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      items.forEach((item, index) => {
        const cleanDishId = item.dishId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'dish';
        const itemRef = doc(db, 'orders', orderId, 'items', `item_${index}_${cleanDishId}`);
        batch.set(itemRef, {
          dishId: item.dishId,
          dishName: item.dishName.slice(0, 100),
          imageUrl: item.imageUrl.slice(0, 300),
          unitPrice: item.unitPrice,
          quantity: Math.min(99, Math.max(1, item.quantity)),
          note: (item.note || '').slice(0, 150),
        });
      });

      if (saveAsDefault) {
        const profileRef = doc(db, 'users', user.uid, 'private', 'profile');
        batch.set(profileRef, {
          uid: user.uid,
          fullName: customerName.trim().slice(0, 100),
          phone: phone.trim().slice(0, 20),
          defaultAddress: shippingAddress.trim().slice(0, 300),
          email: (user.email || '').slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setCompletedOrderCode(orderCode);
      setGatewayPhase('done');
      onOrderSuccess(orderCode);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
      } catch {
        setErrorMsg('Không thể tạo đơn hàng lúc này. Vui lòng thử lại sau ít giây.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueFromForm = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!user) {
      onSignIn();
      return;
    }
    if (!validateDeliveryFields()) return;

    if (paymentMethod === 'cod') {
      void commitOrderToFirestore('unpaid', `COD-${pendingOrderCode}`);
      return;
    }
    setGatewayPhase('gateway');
  };

  const handleConfirmCardGateway = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!showOtpStep) {
      const digits = cardNumber.replace(/\s+/g, '');
      if (!validateLuhn(digits)) {
        setErrorMsg('Số thẻ chưa hợp lệ theo chuẩn kiểm tra Luhn. Thử thẻ mẫu 4532 0151 1283 0366.');
        return;
      }
      if (cardHolder.trim().length < 2) {
        setErrorMsg('Vui lòng nhập tên chủ thẻ in trên mặt thẻ.');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setErrorMsg('Ngày hết hạn cần đúng định dạng MM/YY.');
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setErrorMsg('Mã CVV gồm 3 hoặc 4 chữ số.');
        return;
      }
      setShowOtpStep(true);
      return;
    }

    if (otpInput.trim() !== '123456') {
      setErrorMsg('Mã xác thực OTP 3D-Secure chưa chính xác (nhập 123456 để hoàn tất).');
      return;
    }

    const brand = detectCardBrand(cardNumber);
    const last4 = cardNumber.replace(/\D/g, '').slice(-4);
    void commitOrderToFirestore('paid', `${brand.toUpperCase()}-****${last4}-${pendingOrderCode}`);
  };

  const paymentOptions: {
    id: PaymentMethod;
    title: string;
    desc: string;
    icon: typeof QrCode;
  }[] = [
    {
      id: 'vnpay_qr',
      title: 'VNPay QR / VietQR Ngân hàng',
      desc: 'Quét mã QR định danh tự động đối soát trong 5 giây',
      icon: QrCode,
    },
    {
      id: 'momo',
      title: 'Ví điện tử MoMo',
      desc: 'Thanh toán nhanh bằng ứng dụng MoMo trên điện thoại',
      icon: Smartphone,
    },
    {
      id: 'card',
      title: 'Thẻ quốc tế Visa / Mastercard / JCB',
      desc: 'Xác thực 3D-Secure trực tiếp, kiểm tra số thẻ tức thì',
      icon: CreditCard,
    },
    {
      id: 'cod',
      title: 'Thanh toán khi nhận hàng (COD)',
      desc: 'Kiểm tra món nóng hổi và thanh toán tiền mặt cho tài xế',
      icon: Truck,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Thanh toán đơn hàng"
    >
      <div
        className="fixed inset-0 bg-stone-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-stone-200 bg-[#FAF9F7] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-900" />
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Cổng thanh toán Bếp Mộc
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh toán"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 sm:p-8">
          {gatewayPhase === 'done' ? (
            <div className="max-w-lg mx-auto py-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-900 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-emerald-800">
                  Đặt món thành công
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 mt-1">
                  Mã đơn {completedOrderCode}
                </h3>
                <p className="text-sm text-stone-600 mt-3 leading-relaxed">
                  Bếp Mộc đã tiếp nhận đơn hàng của bạn ({PAYMENT_METHOD_LABEL[paymentMethod]}). Đầu bếp sẽ xác nhận và chuẩn bị món nóng hổi trong ít phút.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF9F7] border border-stone-200 text-sm text-left space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-stone-500">Người nhận</span>
                  <span className="font-medium text-stone-900">{customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Tổng thanh toán</span>
                  <span className="font-mono font-semibold text-emerald-900 tabular-nums">
                    {formatVND(totalAmount)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewOrders();
                  }}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  Theo dõi đơn hàng
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 text-sm font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  Tiếp tục xem thực đơn
                </button>
              </div>
            </div>
          ) : gatewayPhase === 'gateway' ? (
            <div className="max-w-xl mx-auto space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-stone-200">
                <div>
                  <p className="text-xs text-stone-500 uppercase tracking-wider">
                    {PAYMENT_METHOD_LABEL[paymentMethod]}
                  </p>
                  <p className="font-mono text-2xl font-bold text-emerald-900 tabular-nums mt-1">
                    {formatVND(totalAmount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGatewayPhase('form');
                    setErrorMsg('');
                  }}
                  className="text-xs font-medium text-stone-600 hover:text-stone-900 underline cursor-pointer"
                >
                  Đổi phương thức
                </button>
              </div>

              {(paymentMethod === 'vnpay_qr' || paymentMethod === 'momo') && (
                <div className="bg-[#FAF9F7] border border-stone-200 rounded-2xl p-6 text-center space-y-5">
                  <div className="inline-block bg-white p-4 rounded-xl border border-stone-200">
                    <svg
                      viewBox="0 0 21 21"
                      className="w-44 h-44 mx-auto"
                      shapeRendering="crispEdges"
                      aria-label="Mã QR thanh toán"
                    >
                      <rect width="21" height="21" fill="#FFFFFF" />
                      {qrMatrix.map((row, rIdx) =>
                        row.map((filled, cIdx) =>
                          filled ? (
                            <rect
                              key={`${rIdx}-${cIdx}`}
                              x={cIdx}
                              y={rIdx}
                              width="1"
                              height="1"
                              fill={paymentMethod === 'momo' ? '#9D174D' : '#14532D'}
                            />
                          ) : null
                        )
                      )}
                    </svg>
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-stone-900">
                      {paymentMethod === 'momo'
                        ? 'Mở ứng dụng MoMo và quét mã để thanh toán'
                        : 'Mở ứng dụng ngân hàng hoặc VNPay để quét mã'}
                    </p>
                    <p className="text-xs text-stone-500">
                      Nội dung chuyển khoản:{' '}
                      <span className="font-mono font-semibold text-stone-800">
                        {pendingOrderCode}
                      </span>{' '}
                      · Hiệu lực còn{' '}
                      <span className="font-mono font-semibold text-amber-700 tabular-nums">
                        {formatTimer(countdown)}
                      </span>
                    </p>
                  </div>

                  {errorMsg && <p className="text-xs text-rose-700">{errorMsg}</p>}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void commitOrderToFirestore(
                        'paid',
                        `${paymentMethod.toUpperCase()}-${pendingOrderCode}`
                      )
                    }
                    className="w-full py-3 px-6 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Đang xác thực giao dịch...' : 'Xác nhận đã thanh toán'}
                  </button>
                </div>
              )}

              {paymentMethod === 'card' && (
                <form
                  onSubmit={handleConfirmCardGateway}
                  className="bg-[#FAF9F7] border border-stone-200 rounded-2xl p-6 space-y-4"
                >
                  {!showOtpStep ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-stone-900">
                          Thông tin thẻ thanh toán quốc tế
                        </span>
                        <span className="text-xs font-mono text-stone-500">
                          {detectCardBrand(cardNumber)}
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="card-num"
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Số thẻ (16 chữ số)
                        </label>
                        <input
                          id="card-num"
                          type="text"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="4532 0151 1283 0366"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCardNumber('4532 0151 1283 0366');
                            setCardHolder(customerName.toUpperCase() || 'NGUYEN VAN AN');
                            setCardExpiry('08/28');
                            setCardCvv('842');
                          }}
                          className="mt-1.5 text-xs text-emerald-900 hover:underline cursor-pointer"
                        >
                          Điền nhanh thẻ thử nghiệm hợp lệ
                        </button>
                      </div>

                      <div>
                        <label
                          htmlFor="card-holder"
                          className="block text-xs font-medium text-stone-700 mb-1"
                        >
                          Tên chủ thẻ
                        </label>
                        <input
                          id="card-holder"
                          type="text"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value.toUpperCase())}
                          placeholder="NGUYEN VAN AN"
                          className="w-full px-3.5 py-2.5 text-sm uppercase bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="card-exp"
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Hết hạn (MM/YY)
                          </label>
                          <input
                            id="card-exp"
                            type="text"
                            maxLength={5}
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            placeholder="08/28"
                            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="card-cvv"
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Mã bảo mật CVV
                          </label>
                          <input
                            id="card-cvv"
                            type="password"
                            maxLength={4}
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value)}
                            placeholder="842"
                            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <ShieldCheck className="w-5 h-5" />
                        <span className="text-sm font-semibold">
                          Xác thực bảo mật 3D-Secure
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 leading-relaxed">
                        Nhập mã OTP 6 chữ số để hoàn tất giao dịch thanh toán{' '}
                        <span className="font-mono font-semibold text-stone-900">
                          {formatVND(totalAmount)}
                        </span>
                        . Mã kiểm thử: <span className="font-mono font-semibold">123456</span>
                      </p>
                      <input
                        type="text"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        placeholder="Nhập mã OTP (123456)"
                        className="w-full px-4 py-3 text-center tracking-[0.4em] text-base font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                      />
                    </div>
                  )}

                  {errorMsg && <p className="text-xs text-rose-700">{errorMsg}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-6 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'Đang xử lý thanh toán...'
                      : showOtpStep
                        ? 'Xác nhận OTP & Đặt đơn'
                        : 'Tiếp tục xác thực thẻ'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={handleContinueFromForm} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 space-y-6">
                {!user && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-amber-900">
                      Vui lòng đăng nhập Google để lưu và theo dõi đơn hàng trực tuyến.
                    </p>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Đăng nhập Google
                    </button>
                  </div>
                )}

                <div className="space-y-4">
                  <h3 className="font-display text-lg font-semibold text-stone-900">
                    1. Thông tin giao món
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="co-name" className="block text-xs font-medium text-stone-700 mb-1">
                        Họ và tên người nhận *
                      </label>
                      <input
                        id="co-name"
                        type="text"
                        required
                        maxLength={100}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Nguyễn Văn An"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                      />
                    </div>
                    <div>
                      <label htmlFor="co-phone" className="block text-xs font-medium text-stone-700 mb-1">
                        Số điện thoại *
                      </label>
                      <input
                        id="co-phone"
                        type="tel"
                        required
                        maxLength={20}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0901 234 567"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="co-addr" className="block text-xs font-medium text-stone-700 mb-1">
                      Địa chỉ giao hàng *
                    </label>
                    <input
                      id="co-addr"
                      type="text"
                      required
                      maxLength={300}
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-notes" className="block text-xs font-medium text-stone-700 mb-1">
                      Ghi chú giao hàng
                    </label>
                    <input
                      id="co-notes"
                      type="text"
                      maxLength={400}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ví dụ: Giao sảnh A, gọi trước khi đến, kèm bộ đũa muỗng..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
                    />
                  </div>
                  {user && (
                    <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveAsDefault}
                        onChange={(e) => setSaveAsDefault(e.target.checked)}
                        className="rounded border-stone-300 text-emerald-900 focus:ring-emerald-800"
                      />
                      <span>Lưu làm địa chỉ mặc định cho các lần đặt tiếp theo</span>
                    </label>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-stone-200">
                  <h3 className="font-display text-lg font-semibold text-stone-900">
                    2. Phương thức thanh toán
                  </h3>
                  <div className="space-y-2.5">
                    {paymentOptions.map((opt) => {
                      const Icon = opt.icon;
                      const selected = paymentMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentMethod(opt.id)}
                          className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3.5 cursor-pointer ${
                            selected
                              ? 'border-emerald-900 bg-emerald-50/40'
                              : 'border-stone-200 bg-white hover:border-stone-300'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              selected
                                ? 'bg-emerald-900 text-white'
                                : 'bg-[#F1EFEA] text-stone-600'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-stone-900">{opt.title}</p>
                            <p className="text-xs text-stone-500 mt-0.5">{opt.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Order summary right */}
              <div className="lg:col-span-5">
                <div className="p-5 rounded-2xl bg-[#FAF9F7] border border-stone-200 space-y-4 sticky top-0">
                  <h3 className="font-display text-lg font-semibold text-stone-900">
                    Tóm tắt đơn hàng
                  </h3>
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {items.map((item) => (
                      <div key={item.dishId} className="flex justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="text-stone-900 font-medium truncate">
                            <span className="font-mono text-xs text-stone-500 mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.dishName}
                          </p>
                          {item.note && (
                            <p className="text-xs text-stone-500 truncate">{item.note}</p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-stone-800 shrink-0">
                          {formatVND(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-stone-200 space-y-2 text-sm">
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
                        <span>Ưu đãi ({appliedPromo})</span>
                        <span className="font-mono tabular-nums">-{formatVND(discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-semibold text-stone-900 pt-2 border-t border-stone-200">
                      <span>Tổng cộng</span>
                      <span className="font-mono tabular-nums text-emerald-900">
                        {formatVND(totalAmount)}
                      </span>
                    </div>
                  </div>

                  {errorMsg && <p className="text-xs text-rose-700">{errorMsg}</p>}

                  <button
                    type="submit"
                    disabled={submitting || items.length === 0}
                    className="w-full py-3 px-6 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {!user
                      ? 'Đăng nhập Google để đặt đơn'
                      : paymentMethod === 'cod'
                        ? submitting
                          ? 'Đang tạo đơn...'
                          : 'Hoàn tất đặt đơn (COD)'
                        : 'Tiếp tục đến cổng thanh toán'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
