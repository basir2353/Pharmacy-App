# HERA Customer App — Feature Gap & Migration Discrepancy Report (`CUSTOMER_APP_PENDING_TASKS.md`)

**Date:** 2026-12-29
**Scope:** Customer App (`E:\Dev\HERA-COMPANY\customer-app`) + Backend (`E:\Dev\HERA-COMPANY\backend`)

---

## 1. Feature Classification Summary

| Feature Area | Classification | Evidence & Current State |
|---|---|---|
| **Login, Registration, Email Verify** | **IMPLEMENTED** | `sign-in.tsx`, `sign-up.tsx`, `verify-email.tsx` wired to `/auth/*` with Keychain persistence (`api.ts`). *(Note: `oauthCustomer` → `POST /auth/oauth` in `api.ts` has **no backend route** in `routes/auth.ts` and is **MISSING**.)* |
| **Home, Pharmacy Selection & Store Catalog** | **IMPLEMENTED** | `(tabs)/index.tsx`, `pharmacies.tsx`, `store/[id].tsx` wired to `/catalog/stores`, `/catalog/products`, `/catalog/mobile-config`. |
| **Medicine Availability & Price Comparison** | **IMPLEMENTED** | `product/[id].tsx` calls `GET /catalog/products/:id/availability` and `GET /catalog/products/:id/alternatives`. |
| **Cart, Quote, Promo & Multi-Store Checkout** | **IMPLEMENTED** | `(tabs)/cart.tsx` and `checkout.tsx` call `POST /orders/quote`, `POST /orders/nearby-stores`, `POST /orders/plan`, `POST /orders/checkout`, `POST /orders`. |
| **Simulated Card Payment & COD** | **IMPLEMENTED (Sandbox/Test Cards)** | `CardPaymentModal.tsx` + `checkout.tsx` call `GET /payments/test-cards` and `POST /payments/simulate`. Real payment gateway integration is **BLOCKED** pending merchant credentials. |
| **Order Tracking, Map, Chat & Notifications** | **IMPLEMENTED** | `track-order.tsx`, `order-chat.tsx`, `notifications.tsx` wired to `/orders/:number/tracking`, `/orders/:number/messages`, `/notifications/*`. |
| **Prescription Upload & Image Replacement** | **IMPLEMENTED** | `prescriptions.tsx` calls `GET /prescriptions/mine`, `POST /prescriptions`, `POST /prescriptions/:number/replace-image`. |
| **Prescription Quotes & Pharmacist Clarifications** | **PARTIAL / MISSING** | Backend already implements `POST /prescriptions/:number/quote/respond` (`routes/prescriptions.ts`) and admin clarification routes (`routes/clinical.ts`, `PrescriptionClarification` table), but **Customer App has no UI or API calls** to respond to prescription quotes or view/submit pharmacist clarifications. |
| **Consultation Discovery & Slot Booking** | **MISSING** | DB tables (`ConsultationSchedulePolicy`, `ConsultationSlot`, `ConsultationAppointment`) and pharmacist/admin routes (`routes/consultations.ts`) exist, but **Customer App has zero consultation discovery, booking, rescheduling, or cancellation endpoints/UI**. |
| **Customer-Facing Video Consultation** | **BLOCKED / MISSING** | Customer App has **no Agora SDK, no video call UI, and no customer video-session endpoints**. Backend `POST /consultations/appointments/:id/video-session` is also **BLOCKED** (`503`) until company-owned `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` are supplied. |
| **Loyalty, Points & Referral Codes** | **PARTIAL (Backend Ready, App Missing)** | Backend `routes/loyalty.ts` already exposes `GET /loyalty/me`, `POST /loyalty/redeem`, `POST /loyalty/referral`, `GET /loyalty/voucher-check`, but **Customer App has zero UI or `api.ts` integration**. |
| **Product Images (`/uploads/products/*.jpg`)** | **BLOCKED (External Assets)** | Missing product image files on backend disk cause `404`s (fallback visuals render in `ProductVisual.tsx`). |
| **Live AI Assistant Provider** | **PARTIAL / QA PENDING** | `POST /ai/chat` (`routes/ai.ts`) works with safety/catalog grounding; live LLM responses depend on `GEMINI_API_KEY` / `OPENAI_API_KEY` configuration. |

---

## 2. Task 5 — Prisma Migration Status Discrepancy (READ-ONLY)

**Command run:** `npx prisma migrate status` (in `E:\Dev\HERA-COMPANY\backend`) + `SELECT` on `_prisma_migrations` (`127.0.0.1:5436`).

### Exact Discrepancy Observed
1. **Local vs Database Migration Count**:
   - `prisma/migrations/` contains **46** local migration directories.
   - `_prisma_migrations` in PostgreSQL contains **56** rows (54 applied `t | f`, plus 2 historical rolled-back attempts `20261202210000_cod_otp_pod` and `20261209003500_user_blocked` that were later re-applied cleanly).
   - Last common migration reported by Prisma: `20261215170000_rider_pickup_verify_customer_fcm`.
2. **1 Local Migration Not Applied**:
   - `20261215180000_rider_payout_ledger` — **do NOT apply** (conflicting legacy `RiderPayRule` / `RiderLedgerEntry` schema, documented as blocked in `backend/docs/DATABASE_RECONCILIATION_REPORT.md`).
3. **9 Applied Database Migrations Missing Locally (`prisma/migrations/`)**:
   - `20261224120000_chat_clinical_foundations`
   - `20261224130000_loyalty_foundation`
   - `20261225120000_consultation_scheduling`
   - `20261225130000_loyalty_referral_codes`
   - `20261225140000_loyalty_refund_accounting`
   - `20261225150000_consultation_policy_configuration`
   - `20261227120000_consultation_pending_cutoffs`
   - `20261227190000_approved_policy_activation`
   - `20261227193000_consultation_video_agora`
4. **Difference vs Previous `DATABASE_RECONCILIATION_REPORT.md`**:
   - In the earlier report, `20261223150000_medicine_equivalent` and `20261228120000_admin_schema_reconciliation` were listed as **pending**.
   - Current `_prisma_migrations` confirms both were **applied on `2026-12-28 13:52 UTC`** (`20261223150000_medicine_equivalent` at `13:52:09.97951+00`, `20261228120000_admin_schema_reconciliation` at `13:52:12.993858+00`).
