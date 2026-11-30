# ParkFinder — Sprint 3B · Proposed Integration Contract for Codex

- **Origin / Author**: Antigravity (Independent Frontend & UX Module)
- **Status**: Proposed candidate — **NOT integrated yet** (pending joint review & backend implementation with Codex)
- **Base SHA**: `5738e03ebaba115e0c7d7a161e7e01dbfcb7bdca` (`fix/sprint-02c-database-validation`)
- **Worktree Branch**: `feature/v3-operator-ui-antigravity`
- **Target Backend**: Existing Supabase PostgreSQL 17.12 schema (`24` public tables with RLS, `SECURITY DEFINER` RPC pattern established in Sprint 2C / 2C.1)

---

## 1. Frontend Dependency Injection Boundary (`OperatorDataAdapter`)

The independent UI (`operator-panel/operator-app.js`) never queries Supabase directly and never imports synthetic fixtures directly. Instead, it resolves an async adapter at boot:

```js
const adapter = window.ParkFinderCustomOperatorAdapter
  || window.ParkFinderOperatorAdapter.createSyntheticOperatorAdapter();
```

To integrate the module with Supabase without rewriting UI or domain logic, Codex can supply `SupabaseOperatorAdapter` implementing the exact async contract below:

```ts
export interface OperatorDataAdapter {
  readonly adapterName: string;
  readonly isSimulated: boolean; // false for SupabaseOperatorAdapter

  getOperatorContext(): Promise<{
    ok: boolean;
    adapterMode: 'synthetic_local' | 'supabase_rpc';
    simulated: boolean;
    actor: {
      id: string;
      email: string;
      fullName: string;
      role: 'driver' | 'operator' | 'owner' | 'admin';
      assignedFacilityIds: string[];
      activeFacilityId: string | null;
      simulatedAuth: boolean;
    };
    facility: FacilitySummary | null;
    referenceNowIso: string; // server NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
  }>;

  listGarageBookings(facilityId: string, filters?: {
    statusGroup?: 'all' | 'confirmed' | 'checked_in' | 'completed' | 'exceptions';
    paymentMethod?: 'all' | 'pay_at_garage' | 'demo_simulated';
    query?: string;
  }): Promise<{ ok: boolean; code: string; bookings: OperatorBooking[]; referenceNowIso: string }>;

  validateBookingCode(facilityId: string, rawCode: string): Promise<{
    ok: boolean;
    valid: boolean;
    verdict: 'allow_checkin' | 'ready_checkout' | 'completed' | 'rejected';
    code: AdmissionCode;
    canCheckIn: boolean;
    canCheckOut: boolean;
    overstayMinutes?: number;
    graceElapsed?: boolean;
    simulated: boolean;
    booking: OperatorBooking | RedactedForeignBooking | null;
  }>;

  performCheckIn(facilityId: string, bookingId: string, payload: {
    physicalSpaceAvailable: boolean;
    bayLabel?: string;
    checkedInAt?: string; // Server MUST use NOW() in production; test timestamp only in QA mode
    note?: string;
    idempotencyKey: string;
  }): Promise<{ ok: boolean; code: string; idempotentReplay?: boolean; booking?: OperatorBooking }>;

  performCheckOut(facilityId: string, bookingId: string, payload: {
    checkedOutAt?: string; // Server MUST use NOW() in production
    overstayHandling?: 'verify_on_site' | 'operational_grace_demo' | 'escalate_support';
    markGaragePaymentRecorded?: boolean;
    note?: string;
    idempotencyKey?: string;
  }): Promise<{
    ok: boolean;
    code: string;
    idempotentReplay?: boolean;
    actualDurationMinutes?: number;
    overstayMinutes?: number;
    booking?: OperatorBooking;
  }>;

  recordVerifiedNoShow(facilityId: string, bookingId: string, payload: {
    note: string;
    idempotencyKey?: string;
  }): Promise<{ ok: boolean; code: string; booking?: OperatorBooking }>;

  listIncidents(facilityId: string): Promise<{ ok: boolean; code: string; incidents: OperatorIncident[] }>;

  createIncident(facilityId: string, payload: {
    type: 'no_physical_space' | 'garage_closed' | 'arrival_out_of_conditions' | 'overstay_conflict' | 'payment_discrepancy' | 'other_operational';
    severity: 'high' | 'medium' | 'low';
    bookingCode?: string | null;
    owner: string;
    mitigation: string;
    summary: string;
  }): Promise<{ ok: boolean; code: string; incident?: OperatorIncident }>;

  updateIncidentStatus(facilityId: string, incidentId: string, payload: {
    status: 'open' | 'escalated' | 'resolved';
    resolutionNote?: string;
  }): Promise<{ ok: boolean; code: string; incident?: OperatorIncident }>;

  getOperationalKpis(facilityId: string): Promise<{ ok: boolean; code: string; kpis: OperationalKpis }>;

  getBookingTimeline(facilityId: string, bookingId: string): Promise<{
    ok: boolean;
    code: string;
    booking?: OperatorBooking;
    events?: BookingAuditEvent[];
  }>;
}
```

---

## 2. Proposed Additive Supabase Schema Changes (Zero Breaking Changes to V2)

Existing tables reused as-is from `5738e03`:
- `public.user_roles` (`role IN ('driver','operator','owner','admin')`)
- `public.operator_assignments` (`facility_id`, `user_id`)
- `public.parking_owners` (`facility_id`, `user_id`)
- `public.parking_facilities`, `public.parking_spaces`
- `public.bookings` (already includes `booking_code`, `status IN ('pending_payment','confirmed','checked_in','completed','cancelled','no_show','expired')`, `payment_method`, `vehicle_snapshot`, `quote_snapshot`)
- `public.booking_events`, `public.payments`, `public.audit_logs`, `public.booking_access_tokens`

Proposed **additive** columns and table for Sprint 3B backend migration (to be reviewed & authored by Codex):

1. **Additive columns on `public.bookings`** (nullable, preserving 100% compatibility with V2 driver RPCs):
   - `checked_in_at timestamptz`
   - `checked_in_by uuid REFERENCES public.profiles(id)`
   - `checked_out_at timestamptz`
   - `checked_out_by uuid REFERENCES public.profiles(id)`
   - `actual_duration_minutes integer CHECK (actual_duration_minutes IS NULL OR actual_duration_minutes > 0)`
   - `overstay_minutes integer NOT NULL DEFAULT 0 CHECK (overstay_minutes >= 0)`
   - `overstay_handling text`
   - `CHECK (checked_out_at IS NULL OR (checked_in_at IS NOT NULL AND checked_out_at > checked_in_at))`
   - Note: `starts_at` and `ends_at` MUST remain untouched by check-in/check-out so planned vs. actual stays are never conflated (`AC-OP-03`).

2. **New fail-closed table `public.operator_incidents`**:
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `incident_code text NOT NULL UNIQUE` (e.g. `INC-2026-001`)
   - `facility_id uuid NOT NULL REFERENCES public.parking_facilities(id)`
   - `booking_id uuid REFERENCES public.bookings(id)`
   - `booking_code text`
   - `incident_type text NOT NULL CHECK (incident_type IN ('no_physical_space','garage_closed','arrival_out_of_conditions','overstay_conflict','payment_discrepancy','other_operational'))`
   - `severity text NOT NULL CHECK (severity IN ('high','medium','low'))`
   - `status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','escalated','resolved'))`
   - `owner_role text NOT NULL`
   - `mitigation_action text NOT NULL`
   - `summary text NOT NULL`
   - `resolution_note text`
   - `pause_sales_recommended boolean NOT NULL DEFAULT false`
   - `created_by uuid NOT NULL REFERENCES public.profiles(id)`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `resolved_by uuid REFERENCES public.profiles(id)`
   - `resolved_at timestamptz`
   - **RLS**: `ALTER TABLE public.operator_incidents ENABLE ROW LEVEL SECURITY; REVOKE ALL FROM PUBLIC, anon, authenticated;` — all reads/writes exclusively via `SECURITY DEFINER` RPCs verifying `operator_assignments` / `parking_owners` / `admin`.

3. **Optional idempotency table or reuse of `booking_events` unique constraint**:
   - Prevent duplicate `operator_checked_in` / `operator_checked_out` events per `booking_id` via partial unique index on `public.booking_events (booking_id, event_type) WHERE event_type IN ('operator_checked_in', 'operator_checked_out', 'operator_no_show_verified')`.

---

## 3. Proposed `SECURITY DEFINER` RPCs for Codex

Every RPC MUST declare `SECURITY DEFINER SET search_path = pg_catalog, public`, validate `auth.uid() IS NOT NULL`, check `pf_is_facility_operator(auth.uid(), p_facility_id)` (checking `user_roles` + `operator_assignments` or `parking_owners` or `admin`), acquire row lock (`FOR UPDATE`) and/or `pg_advisory_xact_lock`, and write to both `public.booking_events` and `public.audit_logs`.

| RPC Name | Maps to Adapter Method | Core Server-Side Invariants |
|---|---|---|
| `pf_operator_get_context()` | `getOperatorContext` | Returns assigned facilities for `auth.uid()`; fails closed (`UNAUTHORIZED_ROLE`) for `driver`-only accounts (`AC-OP-01`). |
| `pf_operator_list_bookings(p_facility_id, p_status_group, p_payment_method, p_query)` | `listGarageBookings` | Scoped strictly to `p_facility_id` after verifying operator assignment. Never leaks bookings from other facilities. |
| `pf_operator_validate_code(p_facility_id, p_booking_code)` | `validateBookingCode` | Normalizes code; if booking belongs to another facility returns `FOREIGN_FACILITY` with **redacted** payload (no driver PII/plate leaked!). Checks status, clearance, and admission window. |
| `pf_operator_check_in(p_facility_id, p_booking_id, p_bay_label, p_note, p_idempotency_key)` | `performCheckIn` | Locks booking row `FOR UPDATE`. If already `checked_in`, returns idempotent `ALREADY_CHECKED_IN` without inserting a second event (`AC-OP-02`). Rejects non-`confirmed` states. Uses server `now()` for `checked_in_at`. |
| `pf_operator_check_out(p_facility_id, p_booking_id, p_overstay_handling, p_mark_garage_paid, p_note, p_idempotency_key)` | `performCheckOut` | Requires `status = 'checked_in'` and `checked_in_at IS NOT NULL` (`AC-OP-03`). Computes `actual_duration_minutes` and `overstay_minutes` from server `now()`. Never mutates `ends_at`, never auto-extends, never marks Mercado Pago approved. |
| `pf_operator_record_no_show(p_facility_id, p_booking_id, p_note)` | `recordVerifiedNoShow` | Requires `status = 'confirmed'` and `now() >= starts_at + interval '15 minutes'` (configurable via `system_settings`). No real penalty charge. |
| `pf_operator_create_incident(p_facility_id, p_type, p_severity, p_booking_code, p_owner, p_mitigation, p_summary)` | `createIncident` | Inserts into `operator_incidents`, appends `incident_logged` to `booking_events` if linked, and sets `pause_sales_recommended = true` when `p_type = 'no_physical_space'` (`AC-OP-04`). |
| `pf_operator_update_incident(p_facility_id, p_incident_id, p_status, p_resolution_note)` | `updateIncidentStatus` | Validates facility ownership; stamps `resolved_at = now()` and `resolved_by = auth.uid()` when resolved. |
| `pf_operator_get_kpis(p_facility_id, p_window_hours)` | `getOperationalKpis` | Computes booked vs. actual and estimated vs. collected in PostgreSQL; returns `NULL` (UI renders `N/A`) for zero denominators (`AC-OP-05`). Keeps `externalCollectedArs = NULL` while MP is deferred (`PF-D30`). |

---

## 4. Standardized Error & Verdict Code Catalog

The frontend UI (`operator-i18n.js`) already handles bilingual ES/EN messages for these exact codes:

- **Positive verdicts**: `OK_CHECKIN`, `OK_CHECKOUT`, `CHECKED_IN`, `CHECKED_OUT`, `IDEMPOTENT_REPLAY`, `ALREADY_CHECKED_IN`, `INCIDENT_CREATED`, `INCIDENT_UPDATED`, `NO_SHOW_RECORDED`
- **Rejection / Error codes**: `UNAUTHORIZED_ROLE`, `FACILITY_NOT_FOUND`, `EMPTY_CODE`, `BOOKING_NOT_FOUND`, `FOREIGN_FACILITY`, `BOOKING_CANCELLED`, `HOLD_EXPIRED`, `PENDING_PAYMENT`, `ALREADY_COMPLETED`, `NO_SHOW_RECORDED`, `OUTSIDE_ADMISSION_WINDOW`, `VEHICLE_INCOMPATIBLE`, `NO_PHYSICAL_SPACE`, `CHECKIN_REQUIRED`, `INVALID_CHECKOUT_TIME`, `INVALID_STATE_TRANSITION`, `GRACE_PERIOD_NOT_ELAPSED`, `SUMMARY_REQUIRED`, `INCIDENT_NOT_FOUND`

---

## 5. Explicit Simulation vs. Production Boundary

| Capability | Current Antigravity Module | Required for Production / Codex Integration |
|---|---|---|
| Authentication & Role Isolation (`AC-OP-01`) | **SIMULATED** via QA actor switcher in `SyntheticOperatorAdapter` | Supabase Auth JWT + `user_roles` + `operator_assignments` + RLS |
| Code Lookup & Foreign Redaction (`AC-OP-02`) | **SIMULATED** in local `operator-adapter.js` | Server-side `pf_operator_validate_code` RPC |
| Check-in / Check-out Timestamps & Idempotency (`AC-OP-02/03`) | **SIMULATED** in browser `localStorage` (`parkfinder_v3_operator_antigravity_v1`) | Server `now()`, `FOR UPDATE` row lock, unique event constraint |
| Capacity Mismatch Sales Pause (`AC-OP-04`) | **SIMULATED** banner recommendation in operator UI | Server-side facility flag checked inside `pf_create_booking_hold` |
| Pay-at-Garage Operator Recording (`V3-M02`) | **SIMULATED** flag `operator_recorded_simulated` (explicitly non-fiscal) | Dedicated reconciliation state; Mercado Pago remains disabled (`PF-D30`) |
| KPI Computation & CSV Export (`AC-OP-05`) | **FUNCTIONAL (client deterministic math)** over **SYNTHETIC** events | Server-side `pf_operator_get_kpis` over real test events in Supabase |
