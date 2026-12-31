# HERA Customer App — End-to-End Customer Journey (`CUSTOMER_APP_WORKFLOW.md`)

**Date:** 2026-12-29
**Scope:** `E:\Dev\HERA-COMPANY\customer-app` ↔ `E:\Dev\HERA-COMPANY\backend`

---

## 1. Complete Customer Journey Flow

```
Onboarding / Auth Gate (onboarding.tsx → auth.tsx → sign-in.tsx / sign-up.tsx → verify-email.tsx)
   │
   ▼
Home Tab ((tabs)/index.tsx) ──► Notifications (notifications.tsx) / Reminders (reminders.tsx) / AI Help ((tabs)/ai.tsx)
   │
   ├──► Pharmacy Selection (pharmacies.tsx → store/[id].tsx)
   │       └── Selects active store (`selectedStoreId`) & filters catalog/categories/strengths
   │
   ├──► Medicine Catalogue & Search (search.tsx / scan.tsx / scan-history.tsx)
   │       └── Category/strength/company filters, live suggest, barcode/OCR scan
   │
   ├──► Product Detail & Comparison (product/[id].tsx)
   │       └── Multi-store availability & price comparison (`loadAvailability`),
   │           medicine alternatives (`loadMedicineAlternatives`), safety check (`checkMedicineSafety`),
   │           reviews (`loadProductReviews`), back-in-stock notify (`notifyBackInStock`)
   │
   ▼
Cart Tab ((tabs)/cart.tsx)
   │   └── Quantity adjustments, promo code validation (`validatePromo`), live order quote (`quoteOrder`)
   │
   ▼
Checkout (checkout.tsx)
   │   ├── Address selection / map pin (addresses.tsx / address-map.tsx)
   │   ├── Nearby eligible store planning (`loadNearbyStores` / `planCheckout`)
   │   ├── Payment selection: COD or Card (`CardPaymentModal` → `/payments/test-cards` + `/payments/simulate`)
   │   └── Prescription gate if Rx-required item in cart (`prescriptions.tsx` / `submitPrescription`)
   │
   ├──► Prescription Upload & Verification (prescriptions.tsx)
   │       └── Upload photo (`POST /prescriptions`), replace unreadable image (`POST /prescriptions/:number/replace-image`),
   │           pharmacist chat (`pharmacist-chat.tsx` via `/messages/mine*`)
   │       [GAP: No customer UI/API for PrescriptionClarification or Quote response]
   │
   ▼
Order Confirmation (order-success.tsx → receipt.tsx)
   │   └── Placed via `POST /orders` or `POST /orders/checkout`
   │
   ▼
Delivery Tracking (track-order.tsx → order-chat.tsx)
   │   └── Live polling (`GET /orders/:number/tracking`), timeline (`trackSteps.ts`),
   │       TrackingMap (customer/store/rider GPS), order chat (`GET/POST /orders/:number/messages`)
   │
   ▼
Completion & Post-Order (orders.tsx → write-review.tsx / write-product-review.tsx / reorder.tsx)
       └── Delivery OTP / POD completion, Store/Rider/Product reviews, Buy Again (`POST /orders/buy-again`)
```

---

## 2. Stage-by-Stage Screen & State Summary

| Stage | Primary Screen(s) | Key State / Context (`AppContext.tsx`) | Notes |
|---|---|---|---|
| **1. Login / Registration** | `onboarding.tsx`, `auth.tsx`, `sign-in.tsx`, `sign-up.tsx`, `verify-email.tsx` | `authState`, `user`, Keychain token (`hera.pharmacy.customer-auth`) | Supports email/password, email verification, and forgot/reset password. OAuth (`POST /auth/oauth`) is wired in `api.ts` but **not implemented on the backend** (returns 404). |
| **2. Home** | `(tabs)/index.tsx` | `products`, `selectedStoreId`, `mobileConfig`, `notifications` | Loads catalog, mobile config/promos, system currency, and notifications. |
| **3. Pharmacy Selection** | `pharmacies.tsx`, `store/[id].tsx` | `selectedStoreId`, `selectStoreForCheckout`, `addresses` | Checks store `orderEligible`, `available`, `orderEligibilityReason`, operating hours, and store categories. |
| **4. Medicine Catalogue** | `(tabs)/index.tsx`, `store/[id].tsx`, `favorites.tsx` | `products`, `favorites`, `catalogStatus` | Scoped by `storeId` when a pharmacy is selected; supports favorites & back-in-stock alerts. |
| **5. Search & Scan** | `search.tsx`, `scan.tsx`, `scan-history.tsx` | `search` query, `categories`, `strengths`, `companies` | Live `/catalog/suggest`, `/catalog/products`, barcode `/catalog/scan/barcode`, OCR `/catalog/scan/analyze`. |
| **6. Comparison & Alternatives** | `product/[id].tsx` | `availability`, `exactAlts`, `relatedAlts` | Compares cross-store stock/price (`/catalog/products/:id/availability`) and alternatives (`/catalog/products/:id/alternatives`). |
| **7. Cart** | `(tabs)/cart.tsx` | `cart`, `promoApplied`, `quote`, `quoteError` | Live server quote via `POST /orders/quote`; enforces single-store or split-checkout planning. |
| **8. Checkout** | `checkout.tsx`, `addresses.tsx`, `address-map.tsx` | `selectedAddressId`, `selectedPaymentId`, `nearbyStores`, `checkoutPlan` | Validates complete address + GPS, plans single/multi-store checkout, simulates card payment if card selected. |
| **9. Prescription** | `prescriptions.tsx`, `pharmacist-chat.tsx` | `prescriptionNumber`, `prescriptions` | Upload & replace prescription image; general/store pharmacist chat. **No clarification/consultation booking UI yet.** |
| **10. Order Confirmation** | `order-success.tsx`, `receipt.tsx` | Latest order number, `loadReceipt` | Displays confirmed order summary and printable/viewable receipt (`GET /orders/:number/receipt`). |
| **11. Delivery Tracking** | `track-order.tsx`, `order-chat.tsx` | `OrderTrackingPayload`, `TrackingMap` | Polls `GET /orders/:number/tracking` for status, ETA, rider GPS, and order messages. |
| **12. Completion** | `orders.tsx`, `write-review.tsx`, `write-product-review.tsx`, `reorder.tsx` | `loadMyOrders`, `loadMyReviews`, `buyAgain` | Store/rider/product reviews for completed orders; Buy Again & reorder reminders. |
