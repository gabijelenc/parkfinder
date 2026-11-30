# ParkFinder EV — Electric Vehicle Charging · Updated Integration Contract for Codex

- **Origin / Author**: Antigravity (Incremental EV Extension over Add-ons baseline `e87880b`)
- **Integration Status**: **NOT INTEGRATED** — Standalone optional pilot candidate pending joint review with Codex and team approval.
- **Base SHA**: `e87880b32121053c689cdb31c4e56cb765189e1f` (`e87880b`, `feature/v3-addons-antigravity`)
- **Worktree Local Branch**: `feature/v3-ev-charging-antigravity`
- **Feature Flag Default**: **OFF (`false`)** outside explicit demo environment (`system_settings.key = 'ev_pilot_enabled'`).

---

## 1. Reused Foundations from Baseline `e87880b`

- Reuses **`SERVICE_BLUEPRINTS`** (`ev_charging` in `addons-module/addons-catalog.js`, with `pilotFlag: 'ev_pilot_demo'`).
- Reuses **`AddonsDataAdapter`** (`addons-module/addons-adapter.js`) via additive methods — zero breaking changes to the 3 cleaning add-ons (`exterior_wash`, `interior_vacuum`, `full_wash`).
- Preserves strict separation: executable runtime code in `addons-module/` only; EV tests, captures, and docs in `02_trabajo/sprint_03_ev_antigravity/`.

---

## 2. Additive `AddonsDataAdapter` Methods for EV Charging

| Method | Scope / Role | Core Server-Side Invariant Required |
|---|---|---|
| `isEvPilotEnabled()` / `setEvPilotEnabled(flag)` | Global feature flag | Backed by `system_settings` (`ev_pilot_enabled = false` default in non-demo). |
| `listFacilityChargers(facilityId, { vehicleProfileKey, startsAtIso, stayDurationMinutes })` | Public / Driver | Returns identifiable chargers (`CHG-*`), linked bay, connector, nominal kW, ARS/kWh tariff, and half-open `[startsAt, endsAt)` conflict status. |
| `quoteBookingWithAddons({ ..., chargerId, vehicleProfileKey, startsAtIso })` | Driver | Extends unified versioned quote with `evChargingSubtotalArs` and `evEstimate` (`estimatedKwh`, `estimatedChargeMinutes`, explicit assumptions) alongside parking + cleaning subtotals. |
| `confirmBookingWithAddons({ ..., chargerId, vehicleProfileKey, startsAtIso })` | Driver | Atomically reserves physical linked bay (`parking_spaces`) + charger interval (`ev_charging_sessions`) + optional cleaning slot under transactional lock; freezes `locked_price_per_kwh_ars` and `locked_estimated_cost_ars`; rejects `CHARGER_INTERVAL_CONFLICT` or `EV_PILOT_DISABLED`. |
| `cancelEvSessionOnly(evSessionId)` | Driver | Partial cancellation: transitions `reserved → cancelled` idempotently, releasing charger interval while preserving confirmed parking booking and any cleaning order. |
| `listFacilityEvOperations(facilityId)` | Operator (`operator_assignments`) | Returns assigned garage's chargers, sessions, and EV incidents only. Fails closed (`UNAUTHORIZED_ROLE`) for `driver` or foreign operators. |
| `setChargerOperationalStatus(facilityId, chargerId, status, reason)` | Operator | Toggles `available` ↔ `out_of_service` without mutating confirmed quotes. |
| `updateChargerTariff(facilityId, chargerId, pricePerKwhArs)` | Operator / Owner | Updates future quotes only; never alters `locked_price_per_kwh_ars` of existing sessions. |
| `startEvChargingSession(facilityId, evSessionId, note)` | Operator | Transitions `reserved → charging`; blocks if parent booking is cancelled or charger is `out_of_service`. |
| `completeEvChargingSession(facilityId, evSessionId, { deliveredKwh, deliveredMinutes, note })` | Operator | Transitions `charging → completed`; stores simulated/metered kWh separately from initial estimate. |
| `interruptEvChargingSession(facilityId, evSessionId, { reason, deliveredKwh, deliveredMinutes, markChargerOutOfService })` | Operator | Transitions `charging → interrupted`, logs auditable `ev_incidents` row, optionally marks charger `out_of_service`. |
| `logEvIncident(facilityId, payload)` | Operator | Logs `charger_fault`, `connector_mismatch`, `charging_interrupted`, `bay_blocked_by_ice`. |
| `getPilotMetrics(facilityId?)` | Operator / Owner | Extends response with `evMetrics` (charger utilization %, sessions rendered, synthetic kWh, completion rate; `NULL` / `N/A` on zero denominator; `externalCollectedArs = NULL`). |

---

## 3. Proposed Additive Supabase Schema (Codex Implementation)

1. **`public.ev_chargers`** (identifiable charger resources linked to compatible bays):
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `charger_code text NOT NULL UNIQUE` (`CHG-OB-01`)
   - `facility_id uuid NOT NULL REFERENCES public.parking_facilities(id)`
   - `space_id uuid NOT NULL`, `FOREIGN KEY (space_id, facility_id) REFERENCES public.parking_spaces(id, facility_id)` (guarantees charger belongs to a real bay in the same garage!)
   - `connector_type text NOT NULL CHECK (connector_type IN ('type2','ccs2','chademo'))`
   - `current_type text NOT NULL CHECK (current_type IN ('AC','DC'))`
   - `nominal_kw numeric(5,2) NOT NULL CHECK (nominal_kw > 0)`
   - `price_per_kwh_ars numeric(10,2) NOT NULL CHECK (price_per_kwh_ars >= 0)`
   - `session_fee_ars numeric(10,2) NOT NULL DEFAULT 0 CHECK (session_fee_ars >= 0)`
   - `operational_status text NOT NULL DEFAULT 'available' CHECK (operational_status IN ('available','out_of_service'))`
   - `out_of_service_reason text`

2. **`public.ev_charging_sessions`** (interval-locked sessions with GiST exclusion constraint):
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `session_code text NOT NULL UNIQUE` (`EVS-2026-XXXXXX`)
   - `booking_id uuid NOT NULL REFERENCES public.bookings(id)`
   - `facility_id uuid NOT NULL REFERENCES public.parking_facilities(id)`
   - `charger_id uuid NOT NULL REFERENCES public.ev_chargers(id)`
   - `starts_at timestamptz NOT NULL`, `ends_at timestamptz NOT NULL`, `CHECK (ends_at > starts_at)`
   - `status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','charging','completed','interrupted','cancelled'))`
   - `estimated_kwh numeric(8,2)`, `estimated_charge_minutes integer`, `delivered_kwh numeric(8,2)`, `delivered_minutes integer`
   - `locked_price_per_kwh_ars numeric(10,2) NOT NULL`, `locked_session_fee_ars numeric(10,2) NOT NULL`, `locked_estimated_cost_ars numeric(12,2) NOT NULL`
   - `quote_id text NOT NULL`, `interruption_reason text`, `started_at timestamptz`, `completed_at timestamptz`
   - **Anti-double-booking database constraint**:
     ```sql
     ALTER TABLE public.ev_charging_sessions
       ADD CONSTRAINT ev_sessions_no_overlapping_charger
       EXCLUDE USING gist (
         charger_id WITH =,
         tstzrange(starts_at, ends_at, '[)') WITH &&
       ) WHERE (status IN ('reserved', 'charging'));
     ```

3. **`public.ev_incidents`** & **Additive `public.vehicles` columns**:
   - `vehicles.powertrain text NOT NULL DEFAULT 'ice' CHECK (powertrain IN ('ice','bev','phev'))`
   - `vehicles.connector_type text CHECK (connector_type IN ('type2','ccs2','chademo'))`
   - `vehicles.battery_kwh numeric(6,2)`, `vehicles.max_ac_kw numeric(5,2)`, `vehicles.max_dc_kw numeric(5,2)`
   - `ev_incidents`: fail-closed RLS (`REVOKE ALL`), accessible strictly through `SECURITY DEFINER` RPCs (`pf_ev_*`) with `SET search_path = pg_catalog, public`.

---

## 4. Standardized EV Error Codes

`EV_PILOT_DISABLED`, `CHARGER_NOT_FOUND`, `CHARGER_OUT_OF_SERVICE`, `CHARGER_INTERVAL_CONFLICT`, `VEHICLE_NOT_EV`, `CONNECTOR_INCOMPATIBLE`, `STAY_TOO_SHORT_FOR_EV`, `BAY_VEHICLE_INCOMPATIBLE`, `BAY_HEIGHT_INCOMPATIBLE`, `EV_SESSION_NOT_FOUND`, `CANNOT_CANCEL_ACTIVE_OR_COMPLETED_EV`, `INVALID_EV_TRANSITION`, `BOOKING_CANCELLED_NO_RESURRECT`, `FOREIGN_FACILITY`, `UNAUTHORIZED_ROLE`.
