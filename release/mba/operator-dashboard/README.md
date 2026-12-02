# Hosted operator dashboard and booking controls

Base: 82ca0d38e8abf5f147048340a7623f1701946612. Target: demo.parkfinder.workers.dev/operator-panel/.

Dashboard and Reservations replace the old flat hosted list. All assigned garages or one garage;
arrival-date ranges in America/Argentina/Buenos_Aires; status distribution and garage drill-down.
Totals are original parking plus original services for confirmed/checked-in bookings, not revenue.
Service reversals are separately reported from SQL. No inferred physical occupancy or payment settlement.

Reservations: code/plate/garage search, state/payment/wash/EV filters, pagination, ART timestamps,
original amount breakdown and expandable controls. Terminal bookings have no access controls.
Confirmed bookings offer check-in; checked-in bookings offer check-out, disabled during active services.
Existing QR validation and native service state transitions remain authoritative. Mutations require a
confirmation and credential where applicable; duplicate UI submissions are blocked. Starting a reserved
service respects the existing service window; cancellations/proration continue through native RPCs.

Reads are bounded to three garages at a time and cached until manual refresh. Switching filters, views,
theme or language does not refetch. Failed facilities are explicitly excluded with a partial-data warning;
if no selected facility can be read, metrics are unavailable rather than fabricated zero totals.

No schema, RLS, Auth-role, booking-engine or migration changes. No new accounts or demo reservations.
No Mercado Pago activation. Separate stable Worker and all historical candidates remain intact.

Focused validation: native online Auth/readonly RPCs against assigned synthetic data; independently
reconciled counts and monetary totals; filters, ART dates, state controls, keyboard entry and pagination;
1440/1280/390/320 px with ES/EN and light/dark. Edge action dispatch and failures use explicitly isolated
UI fixtures with all mutation requests intercepted; no new claim of a remote payment or physical service.
Backend transition invariants retain prior evidence; no historical SQL suite was repeated.
Runtime reads refresh manually; no realtime analytics, financial ledger or physical sensor was added.

## Home navigation and service comparison

The hosted About dialog replaces public QA controls with plain-language demo limitations. QA tools
remain in the offline laboratory. SQL-hydrated operator roles expose a desktop main-nav link and
a fifth mobile-nav entry; guests/drivers do not get those links. Operator/service shortcuts were
removed from Profile. Booking-time wash/EV selection is unchanged. The operator header reuses
the actual home brand artwork and tagline, with pill links, theme control and ES/EN segments.

The first dashboard KPI counts assigned garages with eligible auto availability (1.55 m height),
using pf_get_catalog_availability for an explicit future one-hour window. Available spaces and ART
window are shown separately from history filters. Missing/failed availability reads display unknown,
not zero. Filtering or switching views never creates additional availability queries.

Wash vs. EV compares original, retained and reversed service amounts returned by native orders,
scoped to assigned garages and selected arrival date. Retained amounts are not proof of collection,
real income or completed physical work. No payment or booking histories were changed.
