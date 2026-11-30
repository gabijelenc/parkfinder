#!/usr/bin/env node
/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity) · Domain & Adapter Tests
 * Run: node 02_trabajo/sprint_03_addons_antigravity/tests/addons_domain_tests.js
 * ============================================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

const Catalog = require(path.resolve(__dirname, '../addons-module/addons-catalog.js'));
const Domain = require(path.resolve(__dirname, '../addons-module/addons-domain.js'));
const AdapterFactory = require(path.resolve(__dirname, '../addons-module/addons-adapter.js'));

function createMemStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

const tests = [];
function test(id, name, fn) { tests.push({ id, name, fn }); }

test('ADD-UNIT-01', 'AC-ADD-01: Per-garage catalog differs across Obelisco, Recoleta, and Chacarita', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const ob = await adapter.listFacilityCatalog('fac-obelisco', 'car', 120);
  const rec = await adapter.listFacilityCatalog('fac-recoleta', 'car', 120);
  const cha = await adapter.listFacilityCatalog('fac-chacarita', 'car', 120);

  assert.equal(ob.activeCatalog.length, 3);
  assert.equal(rec.activeCatalog.length, 2);
  assert.ok(!rec.activeCatalog.some((i) => i.serviceCode === 'full_wash'));
  assert.equal(cha.activeCatalog.length, 0);
});

test('ADD-UNIT-02', 'AC-ADD-01: Vehicle and stay duration compatibility enforced', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const motoCat = await adapter.listFacilityCatalog('fac-obelisco', 'motorcycle', 120);
  const motoExt = motoCat.activeCatalog.find((i) => i.serviceCode === 'exterior_wash');
  const motoInt = motoCat.activeCatalog.find((i) => i.serviceCode === 'interior_vacuum');
  const motoFull = motoCat.activeCatalog.find((i) => i.serviceCode === 'full_wash');

  assert.equal(motoExt.eligibility.eligible, true);
  assert.equal(motoInt.eligibility.eligible, false);
  assert.equal(motoInt.eligibility.reasonCode, 'VEHICLE_UNSUPPORTED');
  assert.equal(motoFull.eligibility.eligible, false);
  assert.equal(motoFull.eligibility.reasonCode, 'VEHICLE_UNSUPPORTED');

  const shortStay = await adapter.listFacilityCatalog('fac-obelisco', 'car', 45);
  const shortFull = shortStay.activeCatalog.find((i) => i.serviceCode === 'full_wash');
  assert.equal(shortFull.eligibility.eligible, false);
  assert.equal(shortFull.eligibility.reasonCode, 'STAY_TOO_SHORT');
});

test('ADD-UNIT-03', 'AC-ADD-02 / V3-C07: Anti-duplication blocks combining full_wash with exterior_wash or interior_vacuum', async () => {
  const s1 = Domain.toggleSelectionAntiDuplicate(['exterior_wash', 'interior_vacuum'], 'full_wash');
  assert.deepEqual(s1.selectedCodes, ['full_wash']);
  assert.equal(s1.overlapEvent, 'full_replaced_sub');
  assert.equal(Domain.hasDuplicateComponents(s1.selectedCodes), false);

  const s2 = Domain.toggleSelectionAntiDuplicate(['full_wash'], 'interior_vacuum');
  assert.deepEqual(s2.selectedCodes, ['interior_vacuum']);
  assert.equal(s2.overlapEvent, 'sub_replaced_full');

  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const dupConfirm = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['full_wash', 'exterior_wash'],
    consentGranted: true
  });
  assert.equal(dupConfirm.ok, false);
  assert.equal(dupConfirm.code, 'DUPLICATE_COMPONENT');
});

test('ADD-UNIT-04', 'PF-D29: V3.1 blueprints (detailing, EV, tire pressure, valet) registered as planned and rejected if submitted', async () => {
  const planned = Catalog.listPlannedV31Blueprints().map((b) => b.code).sort();
  assert.deepEqual(planned, ['ev_charging', 'tire_pressure', 'valet_parking', 'wax_detailing']);

  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const res = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 180,
    selectedCodes: ['ev_charging'],
    consentGranted: true
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'NOT_IMPLEMENTED_V31');
});

test('ADD-UNIT-05', 'AC-ADD-02: Versioned quote breaks down parking + add-ons cleanly and supports zero-friction parking-only', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const qParkOnly = await adapter.quoteBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: []
  });
  assert.equal(qParkOnly.quote.parkingSubtotalArs, 12000);
  assert.equal(qParkOnly.quote.addonsSubtotalArs, 0);
  assert.equal(qParkOnly.quote.grandTotalArs, 12000);
  assert.equal(qParkOnly.quote.requiresExplicitConsent, false);

  const qFull = await adapter.quoteBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['full_wash']
  });
  assert.equal(qFull.quote.parkingSubtotalArs, 12000);
  assert.equal(qFull.quote.addonsSubtotalArs, 13500);
  assert.equal(qFull.quote.grandTotalArs, 25500);
  assert.equal(qFull.quote.requiresExplicitConsent, true);
});

test('ADD-UNIT-06', 'AC-ADD-04 / AC-ADD-06: Consent required with add-on, NOT required for parking-only', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const noConsent = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['full_wash'],
    consentGranted: false
  });
  assert.equal(noConsent.ok, false);
  assert.equal(noConsent.code, 'CONSENT_REQUIRED');

  const parkOnly = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: [],
    consentGranted: false
  });
  assert.equal(parkOnly.ok, true);
  assert.equal(parkOnly.booking.addonsSubtotalArs, 0);
});

test('ADD-UNIT-07', 'AC-ADD-03: Service slot depletion preserves parking-only option and returns re-quote', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  await adapter.simulateServiceSlotDepletion('fac-obelisco', 'full_wash');

  const res = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['full_wash'],
    consentGranted: true
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SERVICE_SLOT_UNAVAILABLE');
  assert.equal(res.parkingOnlyQuote.parkingSubtotalArs, 12000);
  assert.equal(res.parkingOnlyQuote.addonsSubtotalArs, 0);
});

test('ADD-UNIT-08', 'AC-ADD-05: Confirmation idempotency key prevents duplicate booking and double slot allocation', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const payload = {
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['interior_vacuum'],
    consentGranted: true,
    idempotencyKey: 'idem-001'
  };
  const first = await adapter.confirmBookingWithAddons(payload);
  assert.equal(first.ok, true);
  assert.equal(first.idempotentReplay, false);

  const second = await adapter.confirmBookingWithAddons(payload);
  assert.equal(second.ok, true);
  assert.equal(second.idempotentReplay, true);
  assert.equal(second.booking.id, first.booking.id);
});

test('ADD-UNIT-09', 'AC-ADD-05: Independent service cancellation releases slot, preserves parking booking & is idempotent', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const created = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['interior_vacuum'],
    consentGranted: true
  });
  const orderId = created.serviceOrders[0].id;
  const cancel1 = await adapter.cancelServiceOrder(orderId);
  assert.equal(cancel1.ok, true);
  assert.equal(cancel1.code, 'SERVICE_CANCELLED');

  const cancel2 = await adapter.cancelServiceOrder(orderId);
  assert.equal(cancel2.ok, true);
  assert.equal(cancel2.idempotentReplay, true);

  const list = await adapter.listSessionBookings();
  const updatedBooking = list.bookings.find((b) => b.id === created.booking.id);
  assert.equal(updatedBooking.bookingStatus, 'confirmed');
  assert.equal(updatedBooking.addonsSubtotalArs, 0);
  assert.equal(updatedBooking.grandTotalArs, 12000);
});

test('ADD-UNIT-10', 'AC-ADD-05: Full booking cancellation cancels linked service orders and prevents resurrection', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const created = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['exterior_wash'],
    consentGranted: true
  });
  const cancelRes = await adapter.cancelFullBooking(created.booking.id);
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.code, 'BOOKING_CANCELLED');

  // Operator cannot resurrect a service order whose parent booking is cancelled
  const resurrect = await adapter.transitionServiceOrderStatus('fac-obelisco', created.serviceOrders[0].id, 'assigned');
  assert.equal(resurrect.ok, false);
  assert.equal(resurrect.code, 'BOOKING_CANCELLED_NO_RESURRECT');
});

test('ADD-UNIT-11', 'AC-ADD-04: Operator authorization enforces role and facility isolation', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const foreign = await adapter.listFacilityServiceOrders('fac-recoleta');
  assert.equal(foreign.ok, false);
  assert.equal(foreign.code, 'UNAUTHORIZED_ROLE');

  await adapter.setSimulatedActor('driver-blocked');
  const blocked = await adapter.listFacilityServiceOrders('fac-obelisco');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'UNAUTHORIZED_ROLE');
});

test('ADD-UNIT-12', 'AC-ADD-04: Operator blocked from starting service without explicit driver consent', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  // so-003 has consentGranted: false
  const blocked = await adapter.transitionServiceOrderStatus('fac-obelisco', 'so-003', 'in_progress');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'CONSENT_REQUIRED_BLOCKED');
});

test('ADD-UNIT-13', 'AC-ADD-04: Valid operator fulfillment lifecycle succeeds with consent and completes order', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const start = await adapter.transitionServiceOrderStatus('fac-obelisco', 'so-001', 'in_progress');
  assert.equal(start.ok, true);
  assert.equal(start.order.status, 'in_progress');

  const done = await adapter.transitionServiceOrderStatus('fac-obelisco', 'so-001', 'completed');
  assert.equal(done.ok, true);
  assert.equal(done.order.status, 'completed');
});

test('ADD-UNIT-14', 'V3-C04 / AC-ADD-02: Garage catalog update applies to new quotes without mutating confirmed orders', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const beforeOrders = await adapter.listFacilityServiceOrders('fac-obelisco');
  const originalPrice = beforeOrders.orders.find((o) => o.id === 'so-001').priceArs;

  await adapter.updateFacilityServiceCatalog('fac-obelisco', [
    { serviceCode: 'full_wash', enabled: true, priceArs: 16000, durationMin: 75, totalSlots: 3 }
  ]);

  const afterOrders = await adapter.listFacilityServiceOrders('fac-obelisco');
  assert.equal(afterOrders.orders.find((o) => o.id === 'so-001').priceArs, originalPrice);

  const newQuote = await adapter.quoteBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    selectedCodes: ['full_wash']
  });
  assert.equal(newQuote.quote.addonsSubtotalArs, 16000);
});

test('ADD-UNIT-15', 'AC-ADD-07: Pilot KPIs return null (N/A) on zero denominators and keep externalCollectedArs null', async () => {
  const empty = Domain.computePilotKpis([], [], []);
  assert.equal(empty.attachRatePct, null);
  assert.equal(empty.onTimeCompletionPct, null);
  assert.equal(empty.incidentRatePct, null);
  assert.equal(empty.externalCollectedArs, null);

  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  const res = await adapter.getPilotMetrics(null);
  assert.equal(res.ok, true);
  assert.equal(res.metrics.externalCollectedArs, null);
  assert.ok(res.metrics.attachRatePct > 0);
});

(async function run() {
  let passed = 0;
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      console.log(`PASS  ${t.id} — ${t.name}`);
    } catch (err) {
      failed++;
      console.error(`FAIL  ${t.id} — ${t.name}: ${err.message}`);
    }
  }
  console.log(`\nSummary: ${passed}/${tests.length} PASS, ${failed} FAIL`);
  process.exit(failed > 0 ? 1 : 0);
})();
