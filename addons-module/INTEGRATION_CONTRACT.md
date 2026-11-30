# ParkFinder — V3 Add-ons (PF-D29) · Proposed Integration Contract for Codex

- **Origin / Author**: Antigravity (Independent Add-ons Frontend & UX Module)
- **Integration Status**: **NOT INTEGRATED** — Standalone candidate pending joint review with Codex and team approval.
- **Base SHA**: `5738e03ebaba115e0c7d7a161e7e01dbfcb7bdca` (`5738e03`)
- **Worktree Local Branch**: `feature/v3-addons-antigravity`
- **Reference Decision & Criteria**: `PF-D29`, `V3-C06`, `V3-C07`, `V31-C01..04`, `AC-ADD-01` through `AC-ADD-07`, `PF-D30` (Mercado Pago deferred).

---

## 1. Runtime vs. Internal Separation

Per deployment hygiene requirements, runtime executable code is strictly isolated from tests, screenshots, and documentation:
- **Runtime executable bundle ONLY**: `addons-module/` (`index.html`, `addons.css`, `addons-catalog.js`, `addons-i18n.js`, `addons-domain.js`, `addons-adapter.js`, `addons-app.js`).
- **Internal docs, tests & evidence ONLY**: `02_trabajo/sprint_03_addons_antigravity/` (never deployed to production static assets).

---

## 2. Frontend Adapter Boundary (`AddonsDataAdapter`)

`addons-module/addons-app.js` interacts exclusively through an async adapter resolved via:

```js
const adapter = window.ParkFinderCustomAddonsAdapter
  || window.ParkFinderAddonsAdapter.createSyntheticAddonsAdapter();
```

Codex can inject `SupabaseAddonsAdapter` implementing these async methods without modifying UI or domain code:

| Method | Responsibility | Server-Side Invariant Required |
|---|---|---|
| `getContext()` | Current authenticated actor, roles, assigned operator facility, active facilities | Derived from `auth.uid()`, `user_roles`, `operator_assignments` |
| `listFacilityCatalog(facilityId, vehicleType, stayDurationMinutes)` | Active V3 offerings for facility + eligibility + separate slot availability + planned V3.1 metadata | Never returns V3.1 blueprints as selectable; filters `is_active = true` |
| `quoteBookingWithAddons({ facilityId, vehicleType, stayDurationMinutes, selectedCodes })` | Versioned itemized quote (`parkingSubtotalArs` + `addonsSubtotalArs` = `grandTotalArs`, `quoteId`, consent flags) | Server computes & persists quote snapshot; rejects overlapping atomic components (`AC-ADD-02`) |
| `confirmBookingWithAddons(payload)` | Atomic hold/confirmation of parking bay + separate service resource slot(s) | `FOR UPDATE` / advisory lock across both bay & service slot pool; verifies `consentGranted = true` when required; idempotency key; on service slot exhaustion returns `SERVICE_SLOT_UNAVAILABLE` + `parkingOnlyQuote` (`AC-ADD-03`) |
| `listSessionBookings()` | Driver's bookings + linked service orders | Scoped strictly to `auth.uid()` |
| `cancelServiceOrder(orderId)` | Independent cancellation of a service order | Releases only service slot, preserves confirmed parking booking, idempotent (`AC-ADD-05`) |
| `cancelFullBooking(bookingId)` | Cancels parking booking + linked service orders | Idempotent; prevents resurrecting cancelled bookings/orders (`AC-ADD-05`) |
| `listFacilityServiceOrders(facilityId)` | Operator service queue + per-garage catalog | Enforces `pf_is_facility_operator(auth.uid(), facilityId)` (`AC-ADD-04`) |
| `transitionServiceOrderStatus(facilityId, orderId, nextStatus, note)` | Advances `requested → assigned → in_progress → completed \| delayed \| incomplete` | Blocks `in_progress` unless `consent_granted_at IS NOT NULL` (`CONSENT_REQUIRED_BLOCKED`); blocks transitions if parent booking is cancelled |
| `updateFacilityServiceCatalog(facilityId, updatedOfferings)` | Updates per-garage enabled flag, price, duration, slot pool capacity | Rejects enabling `implemented = false` (V3.1); never alters already-confirmed orders (`V3-C04`) |
| `logServiceIncident(facilityId, payload)` | Logs `service_delay`, `vehicle_damage_report`, `incomplete_service`, `consent_missing_blocked` | Auditable record linked to `facility_id` & `order_id` |
| `getPilotMetrics(facilityId?)` | Synthetic/test pilot KPIs (`AC-ADD-07`) | Returns `NULL` (`N/A`) on zero denominators; `externalCollectedArs = NULL` while MP deferred (`PF-D30`) |

---

## 3. Proposed Extensible Supabase Schema (Additive Only — Zero Changes to V2)

1. **`public.service_catalog_items`** (global extensible registry — supports V3 & V3.1 without schema rewrites):
   - `code text PRIMARY KEY` (`exterior_wash`, `interior_vacuum`, `full_wash`, plus planned `wax_detailing`, `ev_charging`, `tire_pressure`, `valet_parking`)
   - `release_stage text NOT NULL CHECK (release_stage IN ('v3_pilot','v31_planned'))`
   - `is_implemented boolean NOT NULL DEFAULT false`
   - `category text NOT NULL` (`cleaning`, `detailing`, `energy`, `maintenance`, `mobility`)
   - `components text[] NOT NULL` (atomic overlap check: e.g., `ARRAY['exterior_cleaning','interior_cleaning']` for `full_wash`)
   - `resource_pool_type text NOT NULL` (`wash_bay`, `cleaning_station`, `detailing_bay`, `ev_charger`, `air_station`, `valet_staff`)
   - `requires_access_consent boolean NOT NULL DEFAULT false`
   - `requires_movement_consent boolean NOT NULL DEFAULT false`
   - `metadata_schema jsonb NOT NULL DEFAULT '{}'` (extensibility hook for V3.1 parameters: EV connector/kWh metering, tire OEM PSI, valet custody staff role, detailing inspection checklist)

2. **`public.facility_service_offerings`** (per-garage configuration & separate slot pool):
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `facility_id uuid NOT NULL REFERENCES public.parking_facilities(id) ON DELETE CASCADE`
   - `service_code text NOT NULL REFERENCES public.service_catalog_items(code)`
   - `is_enabled boolean NOT NULL DEFAULT false`
   - `base_price_ars numeric(12,2) NOT NULL CHECK (base_price_ars >= 0)`
   - `duration_minutes integer NOT NULL CHECK (duration_minutes >= 10)`
   - `buffer_minutes integer NOT NULL DEFAULT 10 CHECK (buffer_minutes >= 0)`
   - `max_concurrent_slots integer NOT NULL DEFAULT 1 CHECK (max_concurrent_slots >= 0)`
   - `UNIQUE (facility_id, service_code)`

3. **`public.booking_service_orders`** (transactional service order linked to `public.bookings`):
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `order_code text NOT NULL UNIQUE` (`SRV-2026-XXXXXX`)
   - `booking_id uuid NOT NULL REFERENCES public.bookings(id)`
   - `facility_id uuid NOT NULL REFERENCES public.parking_facilities(id)`
   - `service_code text NOT NULL REFERENCES public.service_catalog_items(code)`
   - `quote_id text NOT NULL`, `price_ars numeric(12,2) NOT NULL`, `duration_minutes integer NOT NULL`
   - `status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','assigned','in_progress','delayed','completed','incomplete','cancelled'))`
   - `consent_granted boolean NOT NULL DEFAULT false`, `consent_granted_at timestamptz`, `consent_text_version text`
   - `was_delayed boolean NOT NULL DEFAULT false`
   - `assigned_operator_id uuid REFERENCES public.profiles(id)`
   - `starts_at timestamptz NOT NULL`, `ends_at timestamptz NOT NULL` (interval for separate service-slot concurrency checks!)
   - `created_at timestamptz NOT NULL DEFAULT now()`, `completed_at timestamptz`

4. **`public.service_order_events` & `public.service_incidents`**:
   - Immutable audit trail for every state transition, consent check, cancellation, and service incident (`service_delay`, `vehicle_damage_report`, `incomplete_service`, `consent_missing_blocked`).
   - All new tables MUST enable RLS and `REVOKE ALL FROM PUBLIC, anon, authenticated`, exposing operations strictly via `SECURITY DEFINER` RPCs (`pf_addons_*`) with `SET search_path = pg_catalog, public`.

---

## 4. Standardized Error Codes Handled by UI

- `ELIGIBLE`, `VEHICLE_UNSUPPORTED`, `STAY_TOO_SHORT`, `NO_SERVICE_SLOT`, `DISABLED_IN_FACILITY`, `NOT_IMPLEMENTED_V31`
- `DUPLICATE_COMPONENT`, `REVALIDATION_REQUIRED`, `SERVICE_SLOT_UNAVAILABLE`, `CONSENT_REQUIRED`, `CONSENT_REQUIRED_BLOCKED`
- `IDEMPOTENT_REPLAY`, `SERVICE_CANCELLED`, `BOOKING_CANCELLED`, `BOOKING_CANCELLED_NO_RESURRECT`, `CANNOT_CANCEL_COMPLETED`
- `UNAUTHORIZED_ROLE`, `FOREIGN_FACILITY`, `INVALID_STATE_TRANSITION`, `ORDER_NOT_FOUND`, `SUMMARY_REQUIRED`

---

## 5. V3.1 Extensibility Readiness (Not Implemented in V3)

The 4 V3.1 services (`wax_detailing`, `ev_charging`, `tire_pressure`, `valet_parking`) are already represented in `addons-catalog.js` with `implemented: false` and explicit capability prerequisites (`futureCapabilities`). Activating any of them in V3.1 only requires:
1. Team & business approval of custody/electrical/safety policies (`PF-D29`).
2. Enabling its capability validator hook in `addons-domain.js` and flipping `is_implemented = true` in `service_catalog_items`.
3. Provisioning its dedicated resource pool (`detailing_bay`, `ev_charger`, `air_station`, `valet_staff`) in `facility_service_offerings`.
