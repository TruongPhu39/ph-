/**
 * Security test specification for Firestore Rules (Dirty Dozen Adversarial Suite).
 * Verifies all 12 adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Dish',
    path: '/dishes/dish_test_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'dish_test_1', name: 'Test', shadowFlag: true }
  },
  {
    id: 2,
    name: 'Non-Admin Menu Manipulation',
    path: '/dishes/dish_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { price: 1 }
  },
  {
    id: 3,
    name: 'Spoofed Order Owner',
    path: '/orders/order_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'victim_uid', orderStatus: 'pending' }
  },
  {
    id: 4,
    name: 'Order Status Bypass',
    path: '/orders/order_bypass',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'attacker_uid', orderStatus: 'completed' }
  },
  {
    id: 5,
    name: 'Post-Completion Tampering',
    path: '/orders/order_done',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { totalAmount: 0 }
  },
  {
    id: 6,
    name: 'PII Cross-Tenant Read',
    path: '/orders/order_user_a',
    operation: 'get',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Orphaned Order Item',
    path: '/orders/missing_order/items/item_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { dishId: 'dish_1', quantity: 1 }
  },
  {
    id: 8,
    name: 'Review Rating Out of Bounds',
    path: '/reviews/dish_1_attacker',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { dishId: 'dish_1', userId: 'attacker', rating: 99 }
  },
  {
    id: 9,
    name: 'Review ID Spoofing',
    path: '/reviews/dish_1_victim',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { dishId: 'dish_1', userId: 'attacker', rating: 5 }
  },
  {
    id: 10,
    name: 'Fake Server Timestamp',
    path: '/orders/order_time',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'attacker', createdAt: '2020-01-01T00:00:00Z' }
  },
  {
    id: 11,
    name: 'Path ID Poisoning',
    path: '/dishes/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Self-Assigned Admin',
    path: '/admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', email: 'attacker@example.com' }
  }
];
