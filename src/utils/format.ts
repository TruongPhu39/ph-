import { BASE_SHIPPING_FEE, FREE_SHIPPING_THRESHOLD, PROMO_CODES } from '../data/seedCatalog';
import { CartItem, OrderStatus, PaymentMethod, PaymentStatus } from '../types';

export function formatVND(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))}đ`;
}

export function formatDateTime(value: unknown): string {
  if (!value) return 'Vừa xong';
  let date: Date | null = null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return 'Vừa xong';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: string; step: number }
> = {
  pending: { label: 'Chờ xác nhận', tone: 'text-amber-800 bg-amber-50 border-amber-200', step: 1 },
  confirmed: { label: 'Đã xác nhận', tone: 'text-sky-800 bg-sky-50 border-sky-200', step: 2 },
  preparing: { label: 'Đang chế biến', tone: 'text-indigo-800 bg-indigo-50 border-indigo-200', step: 3 },
  delivering: { label: 'Đang giao hàng', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200', step: 4 },
  completed: { label: 'Hoàn tất', tone: 'text-emerald-900 bg-emerald-100 border-emerald-300', step: 5 },
  cancelled: { label: 'Đã hủy', tone: 'text-rose-800 bg-rose-50 border-rose-200', step: 0 },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  vnpay_qr: 'VNPay QR / VietQR',
  momo: 'Ví điện tử MoMo',
  card: 'Thẻ Visa / Mastercard',
  cod: 'Thanh toán khi nhận hàng (COD)',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, { label: string; tone: string }> = {
  paid: { label: 'Đã thanh toán', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  unpaid: { label: 'Chưa thanh toán', tone: 'text-amber-800 bg-amber-50 border-amber-200' },
  refunded: { label: 'Đã hoàn tiền', tone: 'text-stone-700 bg-stone-100 border-stone-300' },
};

export function calculateCartTotals(items: CartItem[], promoCode: string) {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const baseShipping = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : BASE_SHIPPING_FEE;
  const normalizedPromo = promoCode.trim().toUpperCase();
  const rule = PROMO_CODES.find((p) => p.code === normalizedPromo);

  let discount = 0;
  let shippingFee = baseShipping;
  let promoError = '';
  let appliedPromo = '';

  if (normalizedPromo) {
    if (!rule) {
      promoError = 'Mã ưu đãi không hợp lệ.';
    } else if (subtotal < rule.minSubtotal) {
      promoError = `Đơn tối thiểu ${formatVND(rule.minSubtotal)} để áp dụng mã ${rule.code}.`;
    } else if (rule.type === 'percent') {
      const raw = Math.round((subtotal * rule.value) / 100);
      discount = rule.maxDiscount ? Math.min(raw, rule.maxDiscount) : raw;
      appliedPromo = rule.code;
    } else if (rule.type === 'shipping') {
      shippingFee = 0;
      appliedPromo = rule.code;
    }
  }

  const totalAmount = Math.max(0, subtotal + shippingFee - discount);
  return {
    subtotal,
    shippingFee,
    discount,
    totalAmount,
    appliedPromo,
    promoError,
  };
}

export function validateLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function detectCardBrand(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'Visa';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (/^35/.test(digits)) return 'JCB';
  return 'Thẻ quốc tế';
}

export function generateDeterministicQrMatrix(seedText: string, size = 21): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (rowOffset: number, colOffset: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[rowOffset + r][colOffset + c] = isBorder || isCenter;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      matrix[r][c] = (Math.abs(hash) % 100) < 48;
    }
  }

  return matrix;
}
