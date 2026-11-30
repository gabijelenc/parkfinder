#!/usr/bin/env node
/* =============================================================================
 * parkFinder — EV Charging Extension (Antigravity) · Domain & Adapter Tests
 * Run: node 02_trabajo/sprint_03_ev_antigravity/tests/ev_charging_domain_tests.js
 * ============================================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

const Catalog = require(path.resolve(__dirname, '../addons-module/addons-catalog.js'));
const EvDomain = require(path.resolve(__dirname, '../addons-module/addons-ev-domain.js'));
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

test('EV-UNIT-01', 'EV Pilot is disabled by default outside explicit demo activation', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage() });
  assert.equal(await adapter.isEvPilotEnabled(), false);

  const chList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.ok(chList.chargers.every((c) => c.eligibility.eligible === false && c.eligibility.reasonCode === 'EV_PILOT_DISABLED'));

  const bookRes = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });
  assert.equal(bookRes.ok, false);
  assert.equal(bookRes.code, 'EV_PILOT_DISABLED');
});

test('EV-UNIT-02', 'Garage EV charger metadata supports filtering garages with/without chargers', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const ctx = await adapter.getContext();
  const ob = ctx.facilities.find((f) => f.id === 'fac-obelisco');
  const rec = ctx.facilities.find((f) => f.id === 'fac-recoleta');
  const cha = ctx.facilities.find((f) => f.id === 'fac-chacarita');

  assert.equal(ob.hasEvChargers, true);
  assert.equal(ob.chargerCount, 4);
  assert.equal(ob.operationalChargerCount, 3);
  assert.equal(rec.hasEvChargers, true);
  assert.equal(rec.chargerCount, 2);
  assert.equal(cha.hasEvChargers, false);
  assert.equal(cha.chargerCount, 0);
});

test('EV-UNIT-03', 'Powertrain and connector compatibility matrix enforced (BEV, PHEV, CHAdeMO, ICE)', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });

  // ICE vehicle rejected with VEHICLE_NOT_EV
  const iceList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ice_car',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.equal(iceList.chargers.find((c) => c.id === 'CHG-OB-01').eligibility.reasonCode, 'VEHICLE_NOT_EV');

  // CHAdeMO BEV rejected on Type 2 and CCS2
  const chaList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_chademo',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.equal(chaList.chargers.find((c) => c.id === 'CHG-OB-01').eligibility.reasonCode, 'CONNECTOR_INCOMPATIBLE');
  assert.equal(chaList.chargers.find((c) => c.id === 'CHG-OB-03').eligibility.reasonCode, 'CONNECTOR_INCOMPATIBLE');

  // PHEV (Type 2 only) accepted on Type 2 AC, rejected on DC CCS2
  const phevList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'phev_suv',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.equal(phevList.chargers.find((c) => c.id === 'CHG-OB-01').eligibility.eligible, true);
  assert.equal(phevList.chargers.find((c) => c.id === 'CHG-OB-03').eligibility.reasonCode, 'CONNECTOR_INCOMPATIBLE');

  // BEV CCS2 accepted on BOTH Type 2 AC and CCS2 DC
  const ccsList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_suv_ccs2',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.equal(ccsList.chargers.find((c) => c.id === 'CHG-OB-01').eligibility.eligible, true);
  assert.equal(ccsList.chargers.find((c) => c.id === 'CHG-OB-03').eligibility.eligible, true);
});

test('EV-UNIT-04', 'Energy, charging time, SoC & cost estimation explicitly documents assumptions', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const q = await adapter.quoteBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });
  assert.equal(q.ok, true);
  const est = q.quote.evEstimate;
  assert.ok(est.estimatedKwh > 0);
  assert.ok(est.estimatedChargeMinutes > 0 && est.estimatedChargeMinutes <= 115);
  assert.equal(est.effectiveKw, Number((7.4 * 0.9).toFixed(2)));
  assert.ok(est.estimatedEndSocPct > est.startSocPct);
  assert.equal(est.simulatedEstimate, true);
  assert.ok(est.assumptions.includes('efficiency_90_pct'));
  assert.ok(est.assumptions.includes('synthetic_illustrative_no_physical_meter'));
});

test('EV-UNIT-05', 'Half-open [startsAt, endsAt) interval conflict prevents double booking while allowing adjacent slots', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  // CHG-OB-02 is seeded reserved for 10:00-12:00 ART
  const overlapping = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:30:00-03:00',
    stayDurationMinutes: 120
  });
  const ch2Overlap = overlapping.chargers.find((c) => c.id === 'CHG-OB-02');
  assert.equal(ch2Overlap.eligibility.eligible, false);
  assert.equal(ch2Overlap.eligibility.reasonCode, 'CHARGER_INTERVAL_CONFLICT');

  // Adjacent half-open interval 12:00-14:00 MUST be eligible!
  const adjacent = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T12:00:00-03:00',
    stayDurationMinutes: 120
  });
  const ch2Adj = adjacent.chargers.find((c) => c.id === 'CHG-OB-02');
  assert.equal(ch2Adj.eligibility.eligible, true);
});

test('EV-UNIT-06', 'Out-of-service charger (CHG-OB-04) rejected cleanly', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const res = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-04'
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CHARGER_OUT_OF_SERVICE');
});

test('EV-UNIT-07', 'Simultaneous parking + EV booking links bay, breaks down total, and blocks second booking on same charger/interval', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const first = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });
  assert.equal(first.ok, true);
  assert.equal(first.booking.linkedBayLabel, 'EV-P1-01');
  assert.equal(first.booking.parkingSubtotalArs, 12000);
  assert.ok(first.booking.evChargingSubtotalArs > 0);
  assert.equal(first.booking.grandTotalArs, first.booking.parkingSubtotalArs + first.booking.evChargingSubtotalArs);
  assert.equal(first.evSession.chargerId, 'CHG-OB-01');

  // Second concurrent attempt for CHG-OB-01 in overlapping interval MUST be rejected
  const second = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T11:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'CHARGER_INTERVAL_CONFLICT');
});

test('EV-UNIT-08', 'Sequential parking + EV charging + cleaning add-on (full_wash) works without overlap conflict', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const res = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 180,
    selectedCodes: ['full_wash'],
    chargerId: 'CHG-OB-01',
    consentGranted: true
  });
  assert.equal(res.ok, true);
  assert.equal(res.booking.executionProtocol, 'sequential_no_simultaneous_wash_ev');
  assert.equal(res.serviceOrders.length, 1);
  assert.ok(res.evSession);
  assert.equal(res.booking.cleaningAddonsSubtotalArs, 13500);
  assert.ok(res.booking.evChargingSubtotalArs > 0);
  assert.equal(res.booking.grandTotalArs, 18000 + 13500 + res.booking.evChargingSubtotalArs);
});

test('EV-UNIT-09', 'Partial EV cancellation releases charger for rebooking while keeping parking confirmed (idempotent)', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const created = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });

  const c1 = await adapter.cancelEvSessionOnly(created.evSession.id);
  assert.equal(c1.ok, true);
  assert.equal(c1.code, 'EV_SESSION_CANCELLED');

  const c2 = await adapter.cancelEvSessionOnly(created.evSession.id);
  assert.equal(c2.ok, true);
  assert.equal(c2.idempotentReplay, true);

  // Parking remains confirmed with evChargingSubtotalArs = 0
  const list = await adapter.listSessionBookings();
  const bk = list.bookings.find((b) => b.id === created.booking.id);
  assert.equal(bk.bookingStatus, 'confirmed');
  assert.equal(bk.evChargingSubtotalArs, 0);
  assert.equal(bk.grandTotalArs, 12000);

  // Charger CHG-OB-01 is now free again at 10:00-12:00!
  const chList = await adapter.listFacilityChargers('fac-obelisco', {
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120
  });
  assert.equal(chList.chargers.find((c) => c.id === 'CHG-OB-01').eligibility.eligible, true);
});

test('EV-UNIT-10', 'Full booking cancellation cancels EV session and blocks operator resurrection', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const created = await adapter.confirmBookingWithAddons({
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T13:00:00-03:00',
    stayDurationMinutes: 120,
    selectedCodes: [],
    chargerId: 'CHG-OB-01'
  });

  const cancel = await adapter.cancelFullBooking(created.booking.id);
  assert.equal(cancel.ok, true);

  const resurrect = await adapter.startEvChargingSession('fac-obelisco', created.evSession.id);
  assert.equal(resurrect.ok, false);
  assert.equal(resurrect.code, 'BOOKING_CANCELLED_NO_RESURRECT');
});

test('EV-UNIT-11', 'Updating charger tariff does not mutate locked tariff or cost of already-confirmed EV sessions', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const before = await adapter.listFacilityEvOperations('fac-obelisco');
  const origSession = before.sessions.find((s) => s.id === 'evs-001');
  const origRate = origSession.lockedPricePerKwhArs;
  const origCost = origSession.lockedEstimatedCostArs;

  await adapter.updateChargerTariff('fac-obelisco', 'CHG-OB-02', 990);

  const after = await adapter.listFacilityEvOperations('fac-obelisco');
  const sameSession = after.sessions.find((s) => s.id === 'evs-001');
  assert.equal(sameSession.lockedPricePerKwhArs, origRate);
  assert.equal(sameSession.lockedEstimatedCostArs, origCost);
});

test('EV-UNIT-12', 'Operator EV lifecycle transitions reserved -> charging -> completed cleanly', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const start = await adapter.startEvChargingSession('fac-obelisco', 'evs-001');
  assert.equal(start.ok, true);
  assert.equal(start.session.status, 'charging');

  const done = await adapter.completeEvChargingSession('fac-obelisco', 'evs-001', { deliveredKwh: 18.4, deliveredMinutes: 110 });
  assert.equal(done.ok, true);
  assert.equal(done.session.status, 'completed');
  assert.equal(done.session.deliveredKwh, 18.4);
});

test('EV-UNIT-13', 'Interrupting active EV charge records partial kWh, logs EV incident & can mark charger out of service', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  // evs-002 is seeded in 'charging' state on CHG-OB-03
  const inter = await adapter.interruptEvChargingSession('fac-obelisco', 'evs-002', {
    reason: 'Disparo térmico simulado en cargador DC.',
    deliveredKwh: 22.0,
    deliveredMinutes: 30,
    markChargerOutOfService: true
  });
  assert.equal(inter.ok, true);
  assert.equal(inter.session.status, 'interrupted');
  assert.equal(inter.session.deliveredKwh, 22.0);
  assert.ok(inter.incident.id.startsWith('EVINC-'));

  // CHG-OB-03 is now out_of_service and cannot accept new bookings
  const ops = await adapter.listFacilityEvOperations('fac-obelisco');
  assert.equal(ops.chargers.find((c) => c.id === 'CHG-OB-03').operationalStatus, 'out_of_service');
});

test('EV-UNIT-14', 'Operator unavailability toggle disables and re-enables a charger cleanly', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const dis = await adapter.setChargerOperationalStatus('fac-obelisco', 'CHG-OB-01', 'out_of_service', 'Revisión cable');
  assert.equal(dis.ok, true);
  assert.equal(dis.charger.operationalStatus, 'out_of_service');

  const ena = await adapter.setChargerOperationalStatus('fac-obelisco', 'CHG-OB-01', 'available');
  assert.equal(ena.ok, true);
  assert.equal(ena.charger.operationalStatus, 'available');
});

test('EV-UNIT-15', 'Operator EV permissions enforce driver denial and cross-garage isolation', async () => {
  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  // Obelisco operator cannot touch Recoleta charger or session
  const foreignCharger = await adapter.setChargerOperationalStatus('fac-obelisco', 'CHG-RC-01', 'out_of_service');
  assert.equal(foreignCharger.ok, false);
  assert.equal(foreignCharger.code, 'FOREIGN_FACILITY');

  const foreignSession = await adapter.startEvChargingSession('fac-obelisco', 'evs-004');
  assert.equal(foreignSession.ok, false);
  assert.equal(foreignSession.code, 'FOREIGN_FACILITY');

  // Driver role blocked completely
  await adapter.setSimulatedActor('driver-blocked');
  const denied = await adapter.listFacilityEvOperations('fac-obelisco');
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'UNAUTHORIZED_ROLE');
});

test('EV-UNIT-16', 'EV metrics return null (N/A) on zero denominators and keep externalCollectedArs null', async () => {
  const empty = EvDomain.computeEvMetrics([], [], []);
  assert.equal(empty.chargerUtilizationPct, null);
  assert.equal(empty.completionSuccessPct, null);
  assert.equal(empty.evIncidentRatePct, null);
  assert.equal(empty.externalCollectedArs, null);

  const adapter = AdapterFactory.createSyntheticAddonsAdapter({ storage: createMemStorage(), evPilotEnabled: true });
  const m = await adapter.getPilotMetrics(null);
  assert.ok(m.evMetrics.chargerUtilizationPct > 0);
  assert.ok(m.evMetrics.totalEstimatedKwh > 0);
  assert.equal(m.evMetrics.externalCollectedArs, null);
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
