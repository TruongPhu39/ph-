# Security Specification — Bếp Mộc Food Storefront

## 1. Data Invariants
1. **Menu Integrity**: Only verified Admins (`isAdmin()`) may create, edit, or delete `categories` and `dishes`. Customers cannot alter dish prices, availability, or create shadow fields.
2. **Order Ownership & PII Isolation**: Every `order` document belongs to a single verified `userId == request.auth.uid`. Only the order owner or an Admin may `get` or `list` an order or its `/items` subcollection.
3. **Order State Machine & Terminal Locking**: Orders must be created with `orderStatus == 'pending'`. Customers may only transition their own `pending` order to `cancelled` (updating only `orderStatus` and `updatedAt`). Once an order reaches `completed` or `cancelled`, non-admins cannot modify it.
4. **Order Line-Item Master Gate**: Writing or reading `/orders/{orderId}/items/{itemId}` requires verifying ownership against the parent `/orders/{orderId}` document via `get()` (or `getAfter()` during atomic creation batch).
5. **Review Authenticity & Rating Sync**: Reviews in `/reviews/{reviewId}` must use `reviewId == dishId + '_' + request.auth.uid`, reference an existing dish in `/dishes/{dishId}`, and bind `userId == request.auth.uid` with rating bounded `1 <= rating <= 5`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
7. **ID & Size Hardening**: All path IDs match `^[a-zA-Z0-9_-]+$` (`size() <= 128`). All strings and arrays have strict `.size()` upper bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Dish**: Creating a dish with `{"isPromoted": true, ...}` -> `PERMISSION_DENIED`.
2. **Non-Admin Menu Manipulation**: Regular customer creating/updating a dish price -> `PERMISSION_DENIED`.
3. **Spoofed Order Owner**: Creating an order with `userId: "victim-uid"` -> `PERMISSION_DENIED`.
4. **Order Status Bypass**: Creating an order directly with `orderStatus: "completed"` -> `PERMISSION_DENIED`.
5. **Post-Completion Tampering**: Non-admin modifying `totalAmount` or `orderStatus` on a `completed` order -> `PERMISSION_DENIED`.
6. **PII Cross-Tenant Read**: User B attempting `get(/orders/orderOfUserA)` or `list(/orders)` without matching `userId` -> `PERMISSION_DENIED`.
7. **Orphaned Order Item**: Creating `/orders/nonexistent/items/1` -> `PERMISSION_DENIED`.
8. **Review Rating Out of Bounds**: Submitting a review with `rating: 10` or `rating: 0` -> `PERMISSION_DENIED`.
9. **Review ID Spoofing**: Submitting a review with `reviewId: "dish1_victim"` while signed in as attacker -> `PERMISSION_DENIED`.
10. **Fake Server Timestamp**: Creating an order with client-forged `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
11. **Path ID Poisoning**: Attempting write to `/dishes/invalid$id*1500chars` -> `PERMISSION_DENIED`.
12. **Self-Assigned Admin**: Regular user writing to `/admins/{theirUid}` -> `PERMISSION_DENIED`.
