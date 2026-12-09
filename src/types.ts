import { Timestamp } from 'firebase/firestore';

export type PaymentMethod = 'vnpay_qr' | 'momo' | 'card' | 'cod';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'delivering'
  | 'completed'
  | 'cancelled';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
}

export interface Dish {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  price: number;
  originalPrice?: number;
  description: string;
  ingredients: string[];
  prepTimeMinutes: number;
  calories: number;
  imageUrl: string;
  isAvailable: boolean;
  isFeatured: boolean;
  ratingAvg: number;
  ratingCount: number;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
  inFirestore?: boolean;
}

export interface CartItem {
  dishId: string;
  dishName: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  note: string;
}

export interface Order {
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  phone: string;
  shippingAddress: string;
  notes: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  orderStatus: OrderStatus;
  subtotal: number;
  shippingFee: number;
  discount: number;
  promoCode: string;
  totalAmount: number;
  itemCount: number;
  firstItemName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OrderItem {
  id: string;
  dishId: string;
  dishName: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  note: string;
}

export interface Review {
  id: string;
  dishId: string;
  dishName: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  orderId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivateProfile {
  uid: string;
  fullName: string;
  phone: string;
  defaultAddress: string;
  email: string;
  updatedAt: Timestamp | null;
}

export interface PromoRule {
  code: string;
  label: string;
  type: 'percent' | 'shipping';
  value: number;
  maxDiscount?: number;
  minSubtotal: number;
}
