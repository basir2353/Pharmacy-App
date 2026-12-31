# HERA Customer App — Day 2 QA Report

**Date:** 2026-12-30  
**Scope:** `E:\Dev\HERA-COMPANY\customer-app` ↔ live local backend `http://127.0.0.1:4000`  
**Backend environment:** local `development` instance, local PostgreSQL `127.0.0.1:5436/hera`  
**Audience:** Rabia (Customer App developer/QA) and Kainat (supervised API learning)

---

## 1. Executive Summary

Day 2 QA verified the Customer App's API contracts, validation behavior, pickup checkout and idempotent replay, pickup tracking alignment, and the 1825 km delivery-radius rule using live local-dev API calls, database snapshots, and automated tests.

**QA verdict for executed scope:** **PASS for API/code/unit scope; NOT APPROVED for full device/end-to-end QA yet** because no Android device/emulator, SMTP service, or valid positive delivery fixture was available.

| Result area | Outcome |
|---|---|
| Initial live read-only API checks | **52 checks passed** (expected statuses recorded) |
| Phase 2A read-only + negative validation | **91 HTTP requests**, 0 mismatches; initial 84 explicit assertions passed, 7 unasserted |
| Phase 2A unasserted-check resolution | **7/7 resolved** (4 asserted from stored evidence, 3 read-only rechecked after 11:00 PKT); 0 mismatches; DB unchanged |
| Phase 2B controlled pickup COD checkout | **10 HTTP checks + 1 replay meta-check passed**; order `RX-10511` created (`201`), replay returned `200 reused:true` with the same order/group |
| Pickup tracking parity | Backend receipt steps match app `buildTrackingSteps(..., 'pickup')`; app contains no rider/delivery steps for pickup |
| Customer focused tests after pickup fix | **77/77 passed, 22 suites** |
| Customer full unit suite (pre-pickup-fix) | **98/98 passed, 24 suites** |
| Backend targeted tests | **44/44 passed, 7 suites** |
| Customer final typecheck after pickup fix | **PASS** (`tsc --noEmit`, exit code 0) |
| Backend / Admin typechecks | **PASS** (recorded exit code 0) |
| Open Customer App FAILs | **0** |
| Customer App defects found and fixed | **2**: sign-up password mismatch; pickup order rendered with delivery/rider tracking UI |
| Blocked / not tested | Android device UI, SMTP registration/verification email, positive delivery checkout fixture, live exact 1825 km boundary, positive card checkout, positive prescription upload/replace, live pickup status progression beyond `placed` |

### Status definitions

- **PASS** — Verified by live local API response, database evidence, and/or executed automated test/code inspection as stated.
- **FAIL** — Confirmed defect against expected behavior. No Customer App FAIL remains open after Day 2 fixes.
- **BLOCKED** — Execution prevented by missing environment, service, or fixture.
- **NOT TESTED** — Not executed, or only code-inspected; not claimed as passing.
- **Developer status** is shown separately from QA status. Implemented code is not the same as QA approval.

---

## 2. Evidence Index

All live evidence was captured in `E:\Android\Temp\opencode\hera-day2-qa\` unless noted. Paths are read-only evidence outside Git.

| Evidence | Timestamp / result | What it proves |
|---|---|---|
| `E:\Android\Temp\opencode\hera-day2-qa\evidence-readonly.json` + `live-readonly.out.log` | Generated `2026-12-30T05:24:43.306Z`; 52 checks | Initial read-only API baseline and expected status checks |
| `E:\Android\Temp\opencode\hera-day2-qa\evidence-phase2a.json` + `phase2a-summary.log` | Started `2026-12-30T05:34:34.198Z` (10:34:34 PKT); 91 checks, mismatches=0, unasserted=7; DB unchanged | Phase 2A read-only and negative validation matrix |
| `E:\Android\Temp\opencode\hera-day2-qa\phase2a.mjs` | Test script | Reproducible Phase 2A requests and assertions, including corrected wording expectations |
| `E:\Android\Temp\opencode\hera-day2-qa\evidence-phase2a-supplement.json` + `phase2a-supplement.log` + `phase2a-supplement.mjs` | Started `2026-12-30T08:59:31.826Z` (13:59:31 PKT); stored assertions 4/4, fresh rechecks 3/3; DB unchanged | Resolution of all 7 originally unasserted checks after Ms Pharmacy's 11:00 PKT opening |
| `E:\Android\Temp\opencode\hera-day2-qa\evidence-phase2b.json` + `phase2b-summary.log` + `phase2b.mjs` | `2026-12-30T05:35:12.814Z`–`05:35:14.943Z`; 11 results all `ok:true` | Controlled local-dev pickup COD checkout, idempotent replay, order reads, DB mutation snapshot |
| `E:\Android\Temp\opencode\hera-day2-qa\phase2b-receipt.html` | Captured from receipt HTML endpoint | Receipt HTML output for `RX-10511` |
| `E:\Android\Temp\opencode\hera-day2-qa\evidence-pickup-tracking.json` + `pickup-tracking-verification.log` + `verify-pickup-tracking.ts` | Verified `2026-12-30T05:38:43.375Z` | Backend pickup receipt steps match app pickup steps; no rider/delivery steps |
| `E:\Android\Temp\opencode\hera-day2-qa\customer-focused-tests-after-pickup-fix.log` | 77 tests, 22 suites, 77 pass, 0 fail | Focused customer tests after pickup-tracking fix |
| `E:\Android\Temp\opencode\hera-customer-tests-1825.log` | 98 tests, 24 suites, 98 pass, 0 fail | Full customer unit suite before pickup-tracking fix |
| `E:\Android\Temp\opencode\hera-customer-typecheck-day2-final.log` | Exit code 0 | Final customer typecheck after pickup-tracking fix |
| `E:\Android\Temp\opencode\hera-customer-typecheck-1825.log` | Exit code 0 | Earlier customer typecheck |
| `E:\Android\Temp\opencode\hera-backend-targeted-1825.log` | 44 tests, 7 suites, 44 pass, 0 fail | Backend targeted 1825 km/checkout/geocode tests |
| `E:\Android\Temp\opencode\hera-backend-typecheck-1825.log` | Exit code 0 | Backend typecheck |
| `E:\Android\Temp\opencode\hera-admin-typecheck-1825.log` | Exit code 0 | Admin typecheck |
| `E:\Android\Temp\opencode\hera-day2-qa\db-inspect.json`, `db-details.txt`, `db-products-promos.txt` | Read-only local-dev DB snapshots | Fixture/store/address/product context |

---

## 3. Environment, Scope & Safety

### Executed

- Live API calls against local development backend `http://127.0.0.1:4000`.
- Read-only catalog, auth, customer profile/orders/prescriptions/notifications endpoints.
- Negative validation calls on nearby stores, quotes, checkout plans, checkout validation, and prescriptions.
- One controlled local-dev positive mutation: pickup COD checkout (`RX-10511`) and idempotent replay.
- Local-dev database snapshots before/after to verify mutations and non-mutations.
- Customer App unit tests, targeted backend tests, and TypeScript checks.
- Source inspection of Customer App UI/API/context wiring and backend contracts where noted.

### Not executed / constraints

- **No Android device or emulator:** prior environment check showed `adb devices` empty and no emulator binary; no APK was rebuilt, installed, or interacted with. No screenshots or device logcat are claimed.
- **No production data, migrations, seeds, direct DB writes, or `.env` edits.**
- **No backend restart/stop performed.**
- **No `git reset`, `clean`, `checkout`, `rebase`, `commit`, or `push` performed.**
- Existing uncommitted WIP in `customer-app` was preserved. Day 2 QA edits are limited to the files listed in Section 6.
- SMTP is not configured in the local backend; no real email was sent.

### Fixture facts relevant to blockers

Observed from `evidence-readonly.json` / `evidence-phase2a.json` and local-dev DB snapshots:

- Seeded customer `michael.johnson@email.com` has three addresses:
  - `Home` (`cmwxddtvi002xtpp8ytgt5m5o`, default): NYC coordinates `40.754612,-73.974672`, missing Pakistani structured fields.
  - `QA Karachi Test` (`cmxn3tdrn00yxk5ckxefq90du`): Karachi coordinates `24.8607,67.0011`, `city: Karachi`, `country: Pakistan`, but **`state: ""`**.
  - `Work` (`cmwxddtvi002ytpp80sv289r7`): NYC, no coordinates.
- Ali Pharmacy (`cmwxddi4a0000tpp8wkdm3hsb`) has map coordinates `24.8607,67.0011` (Karachi pin), city `Faisalabad,islamabad`, `deliveryCities: ["Faisalabad"]`, `maxDeliveryDistanceKm: 40`.
- Ms Pharmacy (`cmxdd7eg30005k580o05nfv4r`) opens at 11:00 PKT on Wednesday; coordinates are in Islamabad (`33.6408126,73.1650727`), delivery cities include Islamabad/Rawalpindi/Gujarkhan/Faisalabad/Lahore.
- City Pharmacy (`cmwxddi5d0001tpp8dvicv9ep`), Health Care Pharmacy, and New Branch have no usable map coordinates and fail closed for delivery.
- Reject Test Pharmacy (`cmy8xwu4q0000k5ow4qazss0f`) is an active test fixture with map pin `24.8607,67.0011`, `weeklyHours: {}`, and no configured delivery rules; it can appear in nearby results.

---

## 4. Test Case Status (TC-01 through TC-10)

| ID | Area | Developer status | QA status | Verified evidence / actual result | Remaining gap |
|---|---|---|---|---|---|
| **TC-01** | Login & Session | Implemented | **PASS (API/code)**; **BLOCKED (device UI)** | `POST /auth/login` seeded customer -> `200`; `GET /auth/me` -> `200`; missing password `400`; unknown email/wrong password `401`; bad token `401`; sign-in min 6 matches backend; session persistence/logout verified by code inspection | Device UI login, Keychain persistence across restart, logout UI not device-tested |
| **TC-02** | Registration & Verify | Implemented; sign-up validation fixed | **BLOCKED (SMTP/device)**; validation unit tests PASS | Sign-up validation now uses backend 8-character minimum (`validateCustomerPassword`); unit tests 3/3 pass; `POST /auth/customer-bootstrap` 404 and `/auth/oauth` 404 observed | Positive registration, verification email/resend, forgot/reset email blocked by no SMTP; device UI not tested |
| **TC-03** | Catalogue & Store Scope | Implemented | **PASS (API/code)**; **BLOCKED (device UI)** | `/catalog/stores` guest/customer/coords requests `200`; missing/invalid coords fail closed; `/catalog/categories`, `/catalog/strengths`, `/catalog/companies`, store-scoped `/catalog/products` `200` | Device UI rendering/navigation not tested |
| **TC-04** | Search & Filters | Implemented | **PASS (API/code)**; **BLOCKED (device UI)** | `/catalog/suggest?q=pan` and empty query `200`; `/catalog/products?q=pan` `200`; filters endpoints `200` | Device keyboard/filter interaction not tested |
| **TC-05** | Comparison & Alternatives | Implemented | **PASS (API/code)**; **BLOCKED (device UI)** | Product detail, `/catalog/products/:id/availability`, `/catalog/products/:id/alternatives` all `200` for Calcium Care (`cmwxddtlo0013tpp8npla0mgx`) | Device comparison UI not tested |
| **TC-06** | Cart & Promo Quote | Implemented | **PASS (API/code)**; **BLOCKED (device UI)** | Ali pickup 1× Yakapsule quote `200`: subtotal `18.5`, delivery `0`, total `18.5`; `HERA1` (case/space-insensitive) discount `8.9`, total `9.6`; invalid promo/out-of-stock/over-stock/wrong-store/empty/unknown product/qty 0/missing storeId rejected; City Rx quote `requiresPrescription:true`; Ms pickup after 11:00 PKT `200` total `194.88` | Device cart/promo UI not tested |
| **TC-07** | Checkout (COD) | Implemented; pickup tracking fixed | **PASS (pickup COD API + negative validation)**; **BLOCKED (positive delivery fixture + device)** | Phase 2B pickup COD `RX-10511` created `201`, replay `200 reused:true`, same order/group; DB mutations exactly matched; 20 checkout negative checks passed; delivery quote/plan rejections verified | Positive standard/express delivery checkout blocked by fixture mismatch; device checkout UI not tested |
| **TC-08** | Checkout (Simulated Card) | Implemented (sandbox/test cards) | **NOT TESTED (positive payment)**; **PASS (discovery/auth)** | `/payments/test-cards` no-token `401`, authenticated `200`; no payment simulation or card order placed | Requires controlled mutation approval and device UI test; real gateway still blocked by merchant credentials |
| **TC-09** | Prescription Upload & Replace | Implemented | **PASS (read/negative/identify/match)**; **NOT TESTED (positive upload/replace)** | `/prescriptions/mine` `200`/`401`; cross-account `PX-2206` detail/image `404`; unknown `PX-9999` `404`; identify/match `200`; 7 upload negative cases rejected; upload directory stayed 0 files; prescription/notice counts unchanged | Positive image upload and replace-image flow not tested (requires safe fixture/device/approval) |
| **TC-10** | Order Tracking & Receipt | Implemented; pickup tracking fixed | **PASS (API/code + pickup parity)**; **BLOCKED (device UI)** | Existing order `RX-10505` detail/tracking/receipt/messages all `200`; new pickup `RX-10511` detail/tracking/receipt/receipt HTML/messages all `200`; pickup receipt steps match app `buildTrackingSteps(..., 'pickup')`; 4 pickup/standard tracking unit tests pass | Device map/timeline/chat UI not tested; live pickup status transitions after `placed` not exercised |

---

## 5. Detailed Verification Results

### 5.1 Initial Read-Only API Baseline — 52 Checks

`evidence-readonly.json` / `live-readonly.out.log` recorded 52 checks against local backend with expected statuses:

- Service health and root `GET /` / `GET /health` -> `200`.
- System currency, mobile config, categories, strengths, companies, product list/search/suggest/store filter/detail/availability/alternatives -> `200` where expected.
- Catalog lookup unknown code -> `404 No product matched that code`.
- Promo `HERA1` valid `200`; empty promo `400`; unknown promo `404`.
- Auth negatives: missing password `400`, unknown account `401`, wrong password `401`, bootstrap disabled `404`, OAuth route `404`, no-token protected endpoints `401`.
- Seeded customer login `200`, `/auth/me` `200`; addresses, orders, prescriptions, test cards, messages, notifications, favorites -> `200` (expected authenticated responses).
- Store queries with missing/invalid/guest coordinates fail closed safely; authenticated order `RX-10505` detail/tracking/receipt/messages -> `200`.
- No assertion failures recorded in the read-only run.

### 5.2 Phase 2A Read-Only & Negative Validation — 91 Requests

`evidence-phase2a.json` / `phase2a-summary.log`:

| Group | Requests | Result |
|---|---|---|
| Seeded login | 1 | `200` |
| `/orders/nearby-stores` | 25 | All expected statuses; 2 initially unasserted, later resolved (see below) |
| `/orders/quote` | 19 | All expected statuses/messages; 3 initially unasserted, later resolved |
| `/orders/plan` | 9 | All expected statuses/messages; 2 initially unasserted, later resolved |
| `/orders/checkout` negative-only | 20 | All rejected with expected `400`/`401`/`409`; no order created |
| `/prescriptions` read/upload-negative | 17 | All expected statuses; no file/prescription/notice mutation |
| **Total** | **91** | **mismatches=0; original explicit assertions 84; unasserted 7** |

**Database/upload state:** Before and after Phase 2A were identical: orders `48`, checkout groups `10`, prescriptions `6`, notices `331`, Ali Yakapsule stock `235`, Ali Loradine stock `0`, City Loradine stock `42`, prescription upload files `0`.

#### Wording-only assertion corrections (2)

The two previously reported wording-only mismatches were test-expectation corrections, not app/backend defects:

1. `nearby.inline-foreign-us` — `400` expected; actual message was `Select a valid Pakistani province or region` because `New York` fails Pakistani region validation before the country check.
2. `chkneg.standard-foreign-address` — `400` expected; same region-first message.

Both are now recorded as `ok=true` in `phase2a-summary.log`; separate country-rule checks (`nearby.inline-country-non-pk` and `chkneg.standard-country-non-pk`) verify `Delivery addresses must be within Pakistan`.

#### Resolution of the 7 originally unasserted checks

`evidence-phase2a-supplement.json` / `phase2a-supplement.log` (13:59:31 PKT) resolved all 7 with 0 failures and no DB mutation (orders `49`, groups `11`, prescriptions `6`, notices `332`, uploads `0` before/after):

| Label | Source | Verified result |
|---|---|---|
| `nearby.inline-karachi.standard.sku-loradine-oos-ali` | Stored evidence | `200`; message exactly `Nearby pharmacies are in range, but none have all cart items in stock. Change items or choose store pickup.`; both returned stores `canFulfillAll:false`; `HER-LOR-030 available:false`, stock `0` at both |
| `nearby.inline-islamabad.standard` | Fresh read-only recheck after 11:00 PKT | `200`; Ms Pharmacy returned at `16.13 km`, `acceptingOrders:true`; Reject Test Pharmacy fixture returned at `1419.48 km`; all distances `<= 1825`; `message:null` |
| `quote.ali.standard.qa-saved-address` | Stored evidence | `400 OUT_OF_CITY`; message `Sorry, Ali Pharmacy does not deliver to Karachi yet. Served areas: Faisalabad.` |
| `quote.ms.pickup.amlodipine-time-sensitive` | Fresh read-only recheck after 11:00 PKT | `200`; `storeName: Ms Pharmacy`, `deliveryZoneLabel: Store pickup`, `deliveryCharge:0`, `productSubtotal: 194.88`, `total: 194.88`, `requiresPrescription:false` (before 11:00 it correctly returned `400 STORE_NOT_ACCEPTING_ORDERS` / `Outside working hours`) |
| `quote.ms.standard.qa-saved-address` | Fresh read-only recheck after 11:00 PKT | `400 CROSS_CITY_STORE`; message `Ms Pharmacy is in Islamabad / Rawalpindi but the delivery pin is in Karachi. Choose a pharmacy near your delivery location.` |
| `plan.ali.standard.qa-saved-address` | Stored evidence | `400 OUT_OF_CITY`; same Ali served-area message as quote |
| `plan.ali.standard.no-address` | Stored evidence | `400 ADDRESS_GPS_REQUIRED`; message `GPS coordinates are missing or invalid. Update your delivery place using Search or Current Location.` (backend falls back to customer's default NYC `Home` address, which fails coordinate validation) |

**Conclusion:** the original 91 requests are now fully asserted across the original evidence and supplement (84 original + 4 stored-evidence resolutions + 3 read-only time-sensitive rechecks), with no mismatches. Rejection-contract passes for delivery do not imply positive delivery checkout is unblocked; see Section 9.

### 5.3 Phase 2B Controlled Pickup COD Checkout & Idempotent Replay

Controlled local-dev mutation only; no cleanup/deletion performed.

- **Request:** `POST /orders/checkout` as Michael Johnson, `deliveryType: "pickup"`, `paymentLabel: "Cash on Delivery"`, `paymentStatus: "unpaid"`, one Yakapsule 500mg from Ali Pharmacy (`cmwxddtn2001btpp8tljdqf4x`), `idempotencyKey: "day2-qa-pickup-1798608914045"`, pickup contact Michael Johnson / Pakistani phone.
- **Create:** `201`; order `RX-10511`; checkout group `cmy9pb44o000bk53gvncabdlt`; total `18.5`; `reused:false`.
- **Replay (identical key/body):** `200`; `reused:true`; same order `RX-10511` and group `cmy9pb44o000bk53gvncabdlt`; `_meta.replayMatchesCreate: true`.
- **Read endpoints:** `/orders/mine` (before/after), `/orders/RX-10511`, `/orders/RX-10511/tracking`, `/orders/RX-10511/receipt`, `/orders/RX-10511/receipt?format=html`, `/orders/RX-10511/messages` all returned `200`.
- **Payload checks:** order status `placed`, delivery type `pickup`, payment `Cash on Delivery / unpaid`; one item `Yakapsule 500mg` (`HER-YAK-020`) at `18.5`; delivery/service/bfp/discount all `0`; `cod.isCod:true`, expected amount `18.5`; no rider assigned.

**DB mutation proof:**

| Snapshot | orders | checkoutGroups | stockMovements | notifications | notices | promoRedemptions | orderActivities | Ali Yak stock |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Before | 48 | 10 | 291 | 135 | 331 | 0 | 142 | 235 |
| After | 49 | 11 | 292 | 136 | 332 | 0 | 143 | 234 |

The replay did not create a second order/group/stock movement. Latest stock movement recorded `-1`, reason `order_fulfillment`, note `Order placement`, order `RX-10511`.

### 5.4 Pickup Tracking / Receipt Alignment and Fix

Phase 2B exposed a Customer App UI/API mismatch:

- Backend receipt/receipt HTML for `RX-10511` returned pickup-specific steps:
  1. `Order confirmed` (`confirmed`, completed)
  2. `Preparing for pickup` (`packed`, pending)
  3. `Ready for pickup` (`ready`, pending)
  4. `Collected` (`collected`, pending)
- The Customer App previously rendered generic delivery/rider steps and rider controls for pickup orders.

**Fix applied (Section 6):** added pickup-aware `buildTrackingSteps(..., deliveryType)` in `src/lib/trackSteps.ts` and pickup UI handling in `src/app/track-order.tsx`.

**Verification:**

- `evidence-pickup-tracking.json` compares live backend receipt steps for `RX-10511` with app `buildTrackingSteps`:
  - `titlesAndCompletionMatchBackendReceiptSteps: true`
  - `appStepIds: ["confirmed","packed","ready","collected"]`
  - `appHasRiderOrDeliverySteps: false`
- New tests cover pickup placed/ready/collected/cancelled states and verify standard delivery keeps rider delivery steps.
- Focused test log after fix: 77/77 pass, 0 fail; final customer typecheck exit 0.

### 5.5 1825 km Delivery Radius Rule

**Automated coverage passed:**

- Customer focused/full tests confirm:
  - hard cap stays `1825 km` even if store/payload asks for more;
  - within and exactly `1825 km` allowed;
  - beyond `1825 km` rejected;
  - missing/invalid distance or unavailable backend fails closed;
  - nearby rows beyond `1825 km` or with missing/invalid distance rejected.
- Backend targeted tests confirm:
  - `delivery pricing allows exactly 1825 km and rejects anything beyond`;
  - out-of-city orders rejected by city mismatch or exceeding `1825 km`;
  - distance boundaries/tiers and fail-closed behavior covered.

**Live API coverage passed for fail-closed validation:**

- Missing coordinates, one-sided coordinates, out-of-Pakistan coordinates, missing/invalid customer/address data, missing store pin, cross-city store/pin mismatch, and wrong delivery-city rules returned expected `400` errors and did not create orders.
- Ms Pharmacy standard quote from Karachi saved address now returns `400 CROSS_CITY_STORE` after store opening; Ali standard quote/plan from Karachi saved address returns `400 OUT_OF_CITY`.

**Live exact-boundary gap:** No eligible delivery fixture with a valid store/address pin at exactly `1825 km` (or just above `1825 km`) was available, so the exact live boundary remains **NOT TESTED live** and relies on the unit/backend tests above.

---

## 6. Code Changes Made in Day 2 QA

Only these Customer App files were edited by Day 2 QA. Existing uncommitted WIP in other files was preserved.

| File | Change | Reason | Verification |
|---|---|---|---|
| `src/app/sign-up.tsx` | Replaced local 6-character password check with `validateCustomerPassword(password)` and used `CUSTOMER_PASSWORD_MIN_LENGTH` in placeholder | Backend registration requires minimum 8 characters; sign-up incorrectly allowed 6–7 | `validateCustomerPassword` unit tests 3/3; typecheck PASS |
| `src/lib/trackSteps.ts` | Added pickup-specific step builder and optional `deliveryType` parameter | Pickup orders must show store-collection steps, not rider/delivery steps | Live parity check against `RX-10511`; focused tests pass |
| `src/app/track-order.tsx` | Pickup labels/guidance, `Pickup from`, pickup contact, no rider panel/actions for pickup, pickup status heading | Remove rider/delivery presentation from pickup tracking | Typecheck PASS; live payload alignment verified by code/parity check; device UI still pending |
| `src/lib/trackSteps.test.ts` | Added pickup placed/status-transition/cancelled tests and standard-delivery regression test | Lock pickup timeline behavior | 4 new tracking tests pass; focused suite 77/77 |
| `docs/CUSTOMER_APP_DAY2_QA_REPORT.md` | Added this QA report | Report deliverables | Documentation only |

No commits or pushes were made. No changes were made to Rider App, backend source, admin portal, `.env`, migrations, seeds, or production data as part of Day 2 QA.

---

## 7. Automated Checks Run

| Check | Scope / command | Result | Log |
|---|---|---|---|
| Customer typecheck (final, after pickup fix) | `npm run typecheck` -> `tsc --noEmit` | **PASS**, exit code `0` | `E:\Android\Temp\opencode\hera-customer-typecheck-day2-final.log` |
| Customer focused unit tests after pickup fix | Backend `tsx --test` over `trackSteps`, `passwordValidation`, `storeDelivery`, `addressComplete`, `addressDraft`, `addressMapping`, `apiConfig`, `apiTransport`, `requestDedup`, `requestKeys` | **77 tests, 22 suites, 77 pass, 0 fail** | `E:\Android\Temp\opencode\hera-day2-qa\customer-focused-tests-after-pickup-fix.log` |
| Customer full unit suite (before pickup fix) | Customer lib test suite | **98 tests, 24 suites, 98 pass, 0 fail** | `E:\Android\Temp\opencode\hera-customer-tests-1825.log` |
| Backend targeted tests | Targeted checkout/radius/address/geocode tests | **44 tests, 7 suites, 44 pass, 0 fail** | `E:\Android\Temp\opencode\hera-backend-targeted-1825.log` |
| Backend typecheck | `npm run typecheck` -> `tsc --noEmit` | **PASS**, exit code `0` | `E:\Android\Temp\opencode\hera-backend-typecheck-1825.log` |
| Admin typecheck | `npm run typecheck` -> `tsc --noEmit` | **PASS**, exit code `0` | `E:\Android\Temp\opencode\hera-admin-typecheck-1825.log` |
| Phase 2A supplement resolution | `node phase2a-supplement.mjs` | **PASS**: 4/4 stored assertions, 3/3 fresh rechecks, 7/7 resolved, DB unchanged | `E:\Android\Temp\opencode\hera-day2-qa\phase2a-supplement.log` |

Note: `npm run typecheck` does not typecheck `*.test.ts`; unit tests were executed with the backend-provided `tsx --test` runner as recorded in the logs.

---

## 8. Findings and Backend/Data Observations (Not Fixed)

### Fixed Customer App defects

1. **Sign-up password mismatch (fixed)** — UI allowed 6 characters while backend registration requires 8; aligned to shared validation constant.
2. **Pickup tracking used delivery/rider UI (fixed)** — pickup receipt steps and pickup guidance now match backend semantics; rider controls hidden for pickup.

### Backend-only / fixture observations (report only; not modified)

1. **Nearby vs quote/plan delivery-city inconsistency:** `/orders/nearby-stores` can list Ali Pharmacy for Karachi based on pin distance/options, while `/catalog/stores` marks Ali unavailable and `/orders/quote`/`/orders/plan` reject with `OUT_OF_CITY` because Ali's `deliveryCities` is `["Faisalabad"]`. Customer App already handles the quote/plan rejection; backend behavior should be reconciled separately.
2. **Extraneous test fixture:** Reject Test Pharmacy (`cmy8xwu4q0000k5ow4qazss0f`) is active with empty hours and can appear in nearby results at `1419.48 km` (within 1825 km). This is fixture/test-data pollution, not a Customer App defect; archiving or correcting the fixture requires backend/admin data approval.
3. **Plan fallback for omitted `addressId`:** `/orders/plan` without `addressId` falls back to the customer's default saved address (`Home` NYC) and returns `ADDRESS_GPS_REQUIRED`. This fails closed but API semantics may be clarified (explicit missing-address error vs fallback).
4. **Code-inspection observations only (not live-tested in Day 2):** `/auth/register` creates `User` before checking `smtpConfigured()` and can leave an unverified orphan on `503 SMTP_NOT_CONFIGURED`; duplicate `/catalog/companies` and `/catalog/lookup` handlers exist; `/orders/checkout` appears to accept card-labeled payment without requiring `paymentTransactionId`; prior audit flagged pricing-policy risk in `backend/src/domain/charges.ts`. No fixes applied here.
5. **Feature gaps already documented in `CUSTOMER_APP_PENDING_TASKS.md`:** loyalty/referral UI, prescription clarification/quote-response flow, consultation discovery/booking, and customer video consultation are not implemented in the app and were not exercised as Day 2 QA passes. Product image files are also absent on backend disk.

---

## 9. BLOCKED / NOT TESTED Register

| Item | Status | Impact | What is needed to unblock |
|---|---|---|---|
| Android device/emulator UI execution, screenshots, logcat | **BLOCKED** | No UI click-through for TC-01..TC-10; no device evidence claimed | Connect device/start emulator; use safe path/device build process; do not rebuild APK without approval |
| Positive registration/verification/resend and forgot/reset email | **BLOCKED** | TC-02 positive flow untestable | Configure SMTP or approved test email service in non-production environment; never fabricate delivery |
| Positive standard/express delivery checkout | **BLOCKED** | TC-07 delivery path cannot complete end-to-end | Correct local-dev fixtures/approved seed: valid Pakistani saved address with state, store map pin, deliveryCities, hours, and distance rules; avoid direct DB edits without approval |
| Live exact 1825 km boundary and >1825 km boundary through eligible checkout fixture | **BLOCKED / NOT TESTED live** | Live boundary only inferred from unit/backend tests plus fail-closed checks | Controlled local-dev test fixture with valid store + delivery pin at exactly 1825 km and just above; approved QA procedure |
| Positive simulated-card checkout/payment | **NOT TESTED** | TC-08 only auth/discovery verified | Explicit approval for controlled payment simulation mutation and device/manual verification; real gateway remains external-credential blocked |
| Positive prescription image upload and replace-image flow | **NOT TESTED** | TC-09 only read/negative/OCR-match verified | Approved local-dev upload fixture/device run and cleanup procedure; avoid leaving attachment artifacts without plan |
| Live pickup status progression after `placed` (preparing/ready/collected) | **NOT TESTED** | Unit tests cover transitions; live order `RX-10511` remains `placed` | Admin-side status progression in local dev with approval, then app/API recheck |
| Device UI rendering, navigation, keyboard, map, chat, session persistence | **BLOCKED / NOT TESTED** | UI-level acceptance pending | Device/emulator + manual test pass |
| Live 1825 km/device address-change eligibility refresh | **BLOCKED / NOT TESTED** | Unit tests cover selection refresh logic; no device execution | Device with valid/updated addresses and backend checks |

---

## 10. Next Required Manual Tests

1. **Connect an Android device/emulator and verify app reachability** (`adb reverse tcp:4000 tcp:4000` or approved LAN base URL). Do not rebuild APK without separate approval if current build/font/launcher WIP needs build considerations.
2. **TC-01 device test:** sign in with seeded customer, force-stop/reopen app to verify Keychain session restore, navigate Home, then sign out and confirm authenticated screens reject access.
3. **TC-02 after SMTP is configured:** register a fresh test customer, receive/enter verification code, verify resend/expiry/error states; then test forgot/reset password email flow.
4. **TC-03 to TC-06 device pass:** browse catalog/search/filter, open store and product comparison/alternatives, add items to cart, apply `HERA1`, confirm displayed subtotal/discount/total match `/orders/quote`.
5. **TC-07 pickup device + live progression:** place one approved pickup COD order in local dev, confirm success/receipt, open tracking and verify pickup labels (`Order confirmed`, `Preparing for pickup`, `Ready for pickup`, `Collected`), no rider UI/actions; progress status through admin/dev safely and confirm UI updates.
6. **TC-07 delivery after fixture correction:** create/approve a valid Pakistani delivery address and eligible store fixture, then test standard and express COD checkout, address-change eligibility refresh, delivery fees/ETA, and order tracking.
7. **TC-08:** with approval, execute simulated-card checkout using published test card and verify `paid` transaction status and receipt.
8. **TC-09:** with an approved safe fixture, upload a valid prescription image, verify OCR/identify/match states, replace unreadable image, and confirm cleanup policy.
9. **1825 km live boundary:** using approved local-dev fixture, verify exactly 1825 km allowed and >1825 km blocked at quote/plan/checkout, plus missing/invalid coordinate fail-closed behavior.

---

## 11. Kainat API Learning Notes & Supervised Test Cases

### API learning notes

- **Base URL:** local backend `http://127.0.0.1:4000`; all QA used the local development database, never production.
- **Authentication:** `POST /auth/login` returns a JWT; protected requests use `Authorization: Bearer <token>`. A missing/invalid token returns `401` (`Sign in required`). Token persistence is client-side (Keychain) and was code-inspected, not device-tested.
- **Read vs write discipline:** `GET` catalog/orders/prescriptions checks are safe; `POST /orders/checkout` mutates orders, stock, notifications, and checkout groups. Positive writes require explicit approval and a documented before/after snapshot.
- **Idempotency:** checkout requires `idempotencyKey` (minimum 8 characters). First request returned `201` with `reused:false`; identical replay returned `200` with `reused:true` and the same order/group—no duplicate order or stock decrement.
- **Validation order:** Pakistani region validation can run before country validation (`New York` state fails region rule first); use a valid Pakistani region with foreign country to test country rule (`Delivery addresses must be within Pakistan`). Phone must be a valid Pakistani mobile; coordinates must be paired and inside Pakistan.
- **Delivery vs pickup:** pickup bypasses delivery address fields and requests only contact info; delivery requires saved address/addressId plus validated GPS and distance/city rules. Pickup quote has delivery charge `0`; pickup order moves through store-collection steps, not rider delivery steps.
- **1825 km rule:** hard ceiling is `1825 km`; configured lower store radius can be more restrictive; city lists do not bypass distance; missing/invalid distance fails closed.
- **Evidence discipline:** record exact request body, status, error code/message, timestamp, and before/after DB counts for writes. Do not treat expected rejections as positive-flow passes.

### Supervised test cases for Kainat (under Rabia/QA supervision)

| Exercise | What to do | Safety / approval |
|---|---|---|
| 1. Read-only catalog smoke | Log in as seeded customer in Postman/curl; call `GET /catalog/products`, `/catalog/suggest?q=pan`, product detail/availability/alternatives; record statuses and key fields | Read-only only; do not expose token/password |
| 2. Quote and promo validation | Call `POST /orders/quote` for Ali pickup with `HERA1` and invalid promo; verify subtotal/discount/total and error codes | Read-only; no checkout mutation |
| 3. Delivery validation negatives | Replay `OUT_OF_CITY`, `CROSS_CITY_STORE`, missing state/phone/coords cases from `phase2a.mjs`; explain why each fails closed | Read-only/negative; do not alter fixtures |
| 4. Pickup idempotency explanation | Review `evidence-phase2b.json`: compare create `201 reused:false` vs replay `200 reused:true`; inspect DB delta table | Observe existing evidence; do not create another order without approval |
| 5. Pickup timeline comparison | Compare `evidence-pickup-tracking.json` backend receipt steps vs app `src/lib/trackSteps.ts`; run the focused `trackSteps.test.ts` with backend `tsx --test` | Tests only; no DB writes |
| 6. Device UI session | On connected device (when available), test login, force-stop/reopen session restore, logout, and report screenshots/observed results | Manual device test under supervision; do not rebuild APK without approval |

---

## 12. Local-Dev Mutation Disclosure & QA Sign-off

- **One controlled local-dev mutation was intentionally created:** order `RX-10511`, checkout group `cmy9pb44o000bk53gvncabdlt`, idempotency key `day2-qa-pickup-1798608914045`, Ali Pharmacy pickup COD, total `18.5`, Yakapsule stock `235 -> 234`, orders `48 -> 49`, stock movements `291 -> 292`, notifications `135 -> 136`, notices `331 -> 332`, order activities `142 -> 143`, promo redemptions unchanged `0`.
- Replay did not add another order/group/stock movement.
- No cleanup/deletion was performed on local dev; this mutation is disclosed for traceability.
- Read-only and negative phases did not mutate counts, stock, or upload files. Supplemental Phase 2A recheck also left counts unchanged.
- No production data/credentials, `.env`, migrations, seeds, or Rider App changes were made.
- No commits or pushes were performed; pre-existing WIP remains preserved.
- **QA sign-off:** API/contract, validation, pickup COD/idempotency, pickup tracking alignment, automated tests, and typechecks are **PASS** with evidence recorded. Full device/end-to-end delivery/email/payment/boundary acceptance remains **BLOCKED / NOT TESTED** until the items in Section 9 are completed and manually verified.
