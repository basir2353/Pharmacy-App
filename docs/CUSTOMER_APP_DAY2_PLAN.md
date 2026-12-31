# HERA Customer App — Day 2 Implementation Plan (`CUSTOMER_APP_DAY2_PLAN.md`)

**Date:** 2026-12-29
**Owners:** Rabia & Kainat (Customer App + Backend Integration)

---

## Priority 1 — Wire Existing Backend Features Missing from Customer App (Low Risk, High Value)

1. **Loyalty & Referrals UI Integration**
   - **Backend (Already Ready):** `GET /loyalty/me`, `POST /loyalty/redeem`, `POST /loyalty/referral`, `GET /loyalty/voucher-check` in `backend/src/routes/loyalty.ts`.
   - **Customer App Work:** Add loyalty API helpers to `src/lib/api.ts`, add a Loyalty & Referrals screen/card in `(tabs)/profile.tsx`, and wire voucher check into `(tabs)/cart.tsx` / `checkout.tsx`.
2. **Prescription Clarification & Quote Response Flow**
   - **Backend:** `POST /prescriptions/:number/quote/respond` **already exists** in `backend/src/routes/prescriptions.ts`. Add only customer-facing clarification routes (`GET /messages/mine/clarifications`, `POST /prescriptions/:number/clarifications`) using existing `PrescriptionClarification` & `ConsultationRecord` tables.
   - **Customer App Work:** Wire `POST /prescriptions/:number/quote/respond` and clarification questions/answers into `prescriptions.tsx` / `pharmacist-chat.tsx`.

---

## Priority 2 — Consultation Discovery & Appointment Booking

1. **Backend Customer Consultation Endpoints** (add to `backend/src/routes/consultations.ts` or a dedicated customer router):
   - `GET /consultations/slots?storeId=...` (list open `ConsultationSlot` rows under enabled `ConsultationSchedulePolicy`).
   - `GET /consultations/appointments/mine` (customer's booked/completed/cancelled appointments).
   - `POST /consultations/appointments` (book an open slot inside a transaction).
   - `POST /consultations/appointments/:id/cancel` (enforce `cancellationLeadMinutes` from `ConsultationSchedulePolicy`).
2. **Customer App Consultation Screens**:
   - Add consultation booking entry point from `pharmacist-chat.tsx` / `store/[id].tsx`, slot picker UI, and "My Consultations" list.

---

## Priority 3 — Blocked / External-Dependency Items (Track Separately)

1. **Customer Video Consultation (Agora)**:
   - Requires company-owned `AGORA_APP_ID` + `AGORA_APP_CERTIFICATE` in `backend/.env`, Agora token generation in `backend/src/routes/consultations.ts`, and `react-native-agora` integration in `customer-app`.
2. **Product Images**:
   - Obtain original product image assets for `backend/uploads/products/` to eliminate `/uploads/products/*.jpg` 404s.
3. **Migration History Recovery**:
   - Obtain the 9 missing `2026-12-24`..`2026-12-27` migration folders from the originating branch/author so `npx prisma migrate status` is clean without inventing SQL.
4. **Day 2 Verification Gate**:
   - Run `customer-app` TypeScript check, unit tests (`src/lib/*.test.ts`), and execute `TC-01` through `TC-10` against live `127.0.0.1:4000`.
