# HERA Customer App — QA Test Cases (`CUSTOMER_APP_QA_TEST_CASES.md`)

**Date:** 2026-12-29
**Target:** `E:\Dev\HERA-COMPANY\customer-app` ↔ `http://127.0.0.1:4000`
**Verification Status:** **Code-verified & executable against `127.0.0.1:4000`; mobile device/emulator execution is QA PENDING.**
**Available Test Account & Data:** Seeded customer `michael.johnson@email.com` (`seed.ts`), active promo `HERA1` (`discount = 8.90` in `PromoCode`), and published test cards via `GET /payments/test-cards`.

---

| ID | Area | Precondition | Steps | Expected Result |
|---|---|---|---|---|
| **TC-01** | **Login & Session** | Registered customer account | Open `sign-in.tsx`, enter valid email & password, tap Sign In | `POST /auth/login` returns `200` + JWT; token saved in Keychain; navigates to Home `(tabs)/index.tsx`. |
| **TC-02** | **Registration & Verify** | Unused email | Open `sign-up.tsx`, submit valid name/email/password; enter verification code in `verify-email.tsx` | `POST /auth/register` creates user; `POST /auth/verify-email` verifies account and signs user in. |
| **TC-03** | **Catalogue & Store Scope** | Active stores with products | Open `pharmacies.tsx`, select a pharmacy (`store/[id].tsx`), tap Shop this store | `GET /catalog/stores/:id` & `GET /catalog/products?storeId=...` load store-scoped products, categories, and eligibility status. |
| **TC-04** | **Search & Filters** | Active catalog | Open `search.tsx`, type medicine name, apply category/strength filter | `GET /catalog/suggest` shows matching suggestions; `GET /catalog/products` returns filtered items without crash. |
| **TC-05** | **Comparison & Alternatives** | Product stocked in 2+ stores or with equivalents | Open `product/[id].tsx`, expand store availability & alternatives | `GET /catalog/products/:id/availability` lists per-store price/stock; `/alternatives` shows exact/related options. |
| **TC-06** | **Cart & Promo Quote** | 1+ item in cart, valid promo `HERA1` | Open `(tabs)/cart.tsx`, adjust quantity, enter promo code `HERA1`, apply | `GET /catalog/promos/validate?code=HERA1` validates promo; `POST /orders/quote` updates subtotal, delivery, discount, total. |
| **TC-07** | **Checkout (COD)** | Complete saved address within delivery radius | Open `checkout.tsx`, select address, Express/Standard delivery, COD, tap Place Order | `POST /orders/plan` & `POST /orders/checkout` (or `POST /orders`) return `201`; navigates to `order-success.tsx`. |
| **TC-08** | **Checkout (Simulated Card)** | Complete saved address | Select Credit/Debit Card in `checkout.tsx`, enter published test card (`4111...`), confirm | `POST /payments/simulate` returns paid transaction ID; order placed with `paymentStatus: paid`. |
| **TC-09** | **Prescription Upload & Replace** | Signed-in customer | Open `prescriptions.tsx`, upload photo; if flagged unreadable, tap Replace Image | `POST /prescriptions` returns `201`; `POST /prescriptions/:number/replace-image` updates image and resets review state. |
| **TC-10** | **Order Tracking & Receipt** | Active/completed order | Open `orders.tsx` → `track-order.tsx` → `receipt.tsx` and `order-chat.tsx` | `GET /orders/:number/tracking` shows live step timeline & map; `GET /orders/:number/receipt` renders itemized totals; chat sends/receives. |
