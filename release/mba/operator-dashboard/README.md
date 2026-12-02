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
