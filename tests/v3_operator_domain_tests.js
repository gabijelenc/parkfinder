#!/usr/bin/env node
/* =============================================================================
 * parkFinder — Sprint 3B · Antigravity Operator Panel Domain & Adapter Tests
 * Run: node 02_trabajo/sprint_03b_antigravity/tests/operator_domain_tests.js
 * ============================================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

const Domain = require(path.resolve(__dirname, '../operator-panel/operator-domain.js'));
const AdapterFactory = require(path.resolve(__dirname, '../operator-panel/operator-adapter.js'));

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

const tests = [];
function test(id, name, fn) {
  tests.push({ id, name, fn });
}

test('OP-UNIT-01', 'Operator scope isolation: Obelisco operator sees only Obelisco bookings (AC-OP-01)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const ctx = await adapter.getOperatorContext();
  assert.equal(ctx.facility.id, 'fac-obelisco');

  const res = await adapter.listGarageBookings(ctx.facility.id);
  assert.equal(res.ok, true);
  assert.equal(res.bookings.length, 9);
  assert.ok(res.bookings.every((b) => b.facilityId === 'fac-obelisco'));
  assert.ok(!res.bookings.some((b) => b.bookingCode === 'PF-2026-9X1Q6B'));

  // Trying to request foreign facility directly must fail closed
  const foreignRes = await adapter.listGarageBookings('fac-recoleta');
  assert.equal(foreignRes.ok, false);
  assert.equal(foreignRes.code, 'UNAUTHORIZED_ROLE');
});

test('OP-UNIT-02', 'Driver role denied across all operator endpoints (AC-OP-01)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  await adapter.setSimulatedActor('driver-blocked');

  const listRes = await adapter.listGarageBookings('fac-obelisco');
  assert.equal(listRes.ok, false);
  assert.equal(listRes.code, 'UNAUTHORIZED_ROLE');

  const valRes = await adapter.validateBookingCode('fac-obelisco', 'PF-2026-8K4M2P');
  assert.equal(valRes.valid, false);
  assert.equal(valRes.code, 'UNAUTHORIZED_ROLE');

  const ciRes = await adapter.performCheckIn('fac-obelisco', 'bkg-001', {});
  assert.equal(ciRes.ok, false);
  assert.equal(ciRes.code, 'UNAUTHORIZED_ROLE');

  const kpiRes = await adapter.getOperationalKpis('fac-obelisco');
  assert.equal(kpiRes.ok, false);
  assert.equal(kpiRes.code, 'UNAUTHORIZED_ROLE');
});

test('OP-UNIT-03', 'Valid confirmed booking code passes admission validation (AC-OP-02)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const res = await adapter.validateBookingCode('fac-obelisco', ' pf-2026-8k4m2p ');
  assert.equal(res.ok, true);
  assert.equal(res.valid, true);
  assert.equal(res.verdict, 'allow_checkin');
  assert.equal(res.code, 'OK_CHECKIN');
  assert.equal(res.canCheckIn, true);
  assert.equal(res.canCheckOut, false);
  assert.equal(res.simulated, true);
});

test('OP-UNIT-04', 'Negative validation rejects unknown, foreign, cancelled, and expired codes (AC-OP-02)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });

  const notFound = await adapter.validateBookingCode('fac-obelisco', 'PF-2026-000000');
  assert.equal(notFound.valid, false);
  assert.equal(notFound.code, 'BOOKING_NOT_FOUND');

  const foreign = await adapter.validateBookingCode('fac-obelisco', 'PF-2026-9X1Q6B');
  assert.equal(foreign.valid, false);
  assert.equal(foreign.code, 'FOREIGN_FACILITY');
  assert.equal(foreign.booking.redacted, true);
  assert.equal(foreign.booking.driverName, undefined);

  const cancelled = await adapter.validateBookingCode('fac-obelisco', 'PF-2026-5C8V3M');
  assert.equal(cancelled.valid, false);
  assert.equal(cancelled.code, 'BOOKING_CANCELLED');

  const expired = await adapter.validateBookingCode('fac-obelisco', 'PF-2026-2H6J9N');
  assert.equal(expired.valid, false);
  assert.equal(expired.code, 'HOLD_EXPIRED');
});

test('OP-UNIT-05', 'Check-in transitions confirmed -> checked_in once and ignores duplicates idempotently (AC-OP-02)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const first = await adapter.performCheckIn('fac-obelisco', 'bkg-001', {
    bayLabel: 'P1-014',
    checkedInAt: '2026-11-30T10:05:00-03:00',
    idempotencyKey: 'ci-test-1'
  });
  assert.equal(first.ok, true);
  assert.equal(first.code, 'CHECKED_IN');
  assert.equal(first.idempotentReplay, false);
  assert.equal(first.booking.status, 'checked_in');
  const eventCountAfterFirst = first.booking.events.length;

  // Duplicate check-in with same or different key must NOT create a second check-in event
  const second = await adapter.performCheckIn('fac-obelisco', 'bkg-001', {
    checkedInAt: '2026-11-30T10:06:00-03:00',
    idempotencyKey: 'ci-test-2'
  });
  assert.equal(second.ok, true);
  assert.equal(second.code, 'ALREADY_CHECKED_IN');
  assert.equal(second.idempotentReplay, true);
  assert.equal(second.booking.events.length, eventCountAfterFirst);
});

test('OP-UNIT-06', 'Check-in blocked when physical space is unavailable (AC-OP-04)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const res = await adapter.performCheckIn('fac-obelisco', 'bkg-001', {
    physicalSpaceAvailable: false
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'NO_PHYSICAL_SPACE');
});

test('OP-UNIT-07', 'Check-out blocked if booking was not checked in first (AC-OP-03)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const res = await adapter.performCheckOut('fac-obelisco', 'bkg-001', {
    checkedOutAt: '2026-11-30T12:00:00-03:00'
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CHECKIN_REQUIRED');
});

test('OP-UNIT-08', 'Check-out rejects departure timestamp earlier than or equal to check-in (AC-OP-03)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const res = await adapter.performCheckOut('fac-obelisco', 'bkg-004', {
    checkedOutAt: '2026-11-30T08:30:00-03:00' // checkedInAt is 08:34
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'INVALID_CHECKOUT_TIME');
});

test('OP-UNIT-09', 'Check-out computes actual effective duration separately and detects overstay without auto-extension (AC-OP-03)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  // bkg-005: planned 07:30-09:30 (120m), checkedInAt 07:35
  const res = await adapter.performCheckOut('fac-obelisco', 'bkg-005', {
    checkedOutAt: '2026-11-30T10:15:00-03:00',
    overstayHandling: 'verify_on_site',
    markGaragePaymentRecorded: true
  });
  assert.equal(res.ok, true);
  assert.equal(res.code, 'CHECKED_OUT');
  assert.equal(res.actualDurationMinutes, 160); // 07:35 -> 10:15
  assert.equal(res.overstayMinutes, 45); // 09:30 -> 10:15
  assert.equal(res.booking.status, 'completed');
  assert.equal(res.booking.endsAt, '2026-11-30T09:30:00-03:00'); // planned end untouched!
  assert.equal(res.booking.paymentStatus, 'operator_recorded_simulated');
});

test('OP-UNIT-10', 'Verified no-show enforces 15-minute grace period rule (R06)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  // bkg-002 starts at 10:30, refNow is 10:15 -> too early
  const early = await adapter.recordVerifiedNoShow('fac-obelisco', 'bkg-002', { note: 'Early test' });
  assert.equal(early.ok, false);
  assert.equal(early.code, 'GRACE_PERIOD_NOT_ELAPSED');

  // bkg-003 starts at 09:30, refNow is 10:15 (45 min elapsed) -> allowed
  const valid = await adapter.recordVerifiedNoShow('fac-obelisco', 'bkg-003', { note: 'Verified absent after 45 min' });
  assert.equal(valid.ok, true);
  assert.equal(valid.booking.status, 'no_show');
});

test('OP-UNIT-11', 'Capacity mismatch incident (no_physical_space) escalates and triggers salesPauseRecommended (AC-OP-04)', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const created = await adapter.createIncident('fac-obelisco', {
    type: 'no_physical_space',
    bookingCode: 'PF-2026-8K4M2P',
    summary: 'Bay P1-014 physically blocked; driver arrived with confirmed reservation.'
  });
  assert.equal(created.ok, true);
  assert.equal(created.incident.severity, 'high');
  assert.equal(created.incident.status, 'escalated');
  assert.equal(created.incident.pauseSalesRecommended, true);

  const kpis = await adapter.getOperationalKpis('fac-obelisco');
  assert.equal(kpis.kpis.salesPauseRecommended, true);
  assert.equal(kpis.kpis.counts.openCapacityIncidents, 1);
  assert.ok(kpis.kpis.rates.inventoryMismatchPct > 0);
});

test('OP-UNIT-12', 'Resolving capacity incident clears salesPauseRecommended and updates median resolution time', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const created = await adapter.createIncident('fac-obelisco', {
    type: 'no_physical_space',
    bookingCode: 'PF-2026-8K4M2P',
    summary: 'Physical bay unavailable.'
  });
  await adapter.advanceSimulatedClock(30);
  const resolved = await adapter.updateIncidentStatus('fac-obelisco', created.incident.id, {
    status: 'resolved',
    resolutionNote: 'Relocated to Recoleta partner garage.'
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.incident.status, 'resolved');

  const kpis = await adapter.getOperationalKpis('fac-obelisco');
  assert.equal(kpis.kpis.salesPauseRecommended, false);
  assert.equal(kpis.kpis.durations.resolvedIncidentCount, 2);
  assert.equal(kpis.kpis.durations.medianIncidentResolutionMinutes, 29); // median of [28, 30]
});

test('OP-UNIT-13', 'KPI computation returns null (N/A) on zero denominators and keeps external MP revenue null (AC-OP-05)', async () => {
  const emptyKpis = Domain.computeOperationalKpis([], [], { totalCapacity: 0 }, '2026-11-30T10:15:00-03:00');
  assert.equal(emptyKpis.rates.fulfillmentPct, null);
  assert.equal(emptyKpis.rates.inventoryMismatchPct, null);
  assert.equal(emptyKpis.rates.bookedUtilizationPct, null);
  assert.equal(emptyKpis.rates.actualUtilizationPct, null);
  assert.equal(emptyKpis.rates.noShowPct, null);
  assert.equal(emptyKpis.durations.avgPlannedMinutes, null);
  assert.equal(emptyKpis.durations.avgActualMinutes, null);
  assert.equal(emptyKpis.durations.medianIncidentResolutionMinutes, null);
  assert.equal(emptyKpis.financials.externalCollectedArs, null);
  assert.equal(emptyKpis.financials.externalCollectedAvailable, false);
});

test('OP-UNIT-14', 'Synthetic CSV export clearly labels synthetic provenance and includes planned/actual columns', async () => {
  const adapter = AdapterFactory.createSyntheticOperatorAdapter({ storage: createMemoryStorage() });
  const ctx = await adapter.getOperatorContext();
  const list = await adapter.listGarageBookings(ctx.facility.id);
  const incs = await adapter.listIncidents(ctx.facility.id);
  const kpiRes = await adapter.getOperationalKpis(ctx.facility.id);

  const csv = Domain.buildSyntheticCsvReport(ctx.facility, list.bookings, incs.incidents, kpiRes.kpis);
  assert.ok(csv.includes('SYNTHETIC_SIMULATED_LOCAL_NOT_REAL_COMMERCIAL_DATA'));
  assert.ok(csv.includes('planned_min,actual_min'));
  assert.ok(csv.includes('PF-2026-1M5S8K'));
  assert.ok(csv.includes('INC-2026-001'));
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
      console.error(`FAIL  ${t.id} — ${t.name}`);
      console.error('      ', err.message);
    }
  }
  console.log(`\nSummary: ${passed}/${tests.length} PASS, ${failed} FAIL`);
  process.exit(failed > 0 ? 1 : 0);
})();
