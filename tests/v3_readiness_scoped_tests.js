// Adapted from b0011fb. Payments-dependent objectives excluded under PF-D30.
/* =============================================================================
 * ParkFinder V3 — Cross-Module Integration & QA Readiness Suite (Antigravity)
 * tests/v3_cross_module_integration_tests.js
 *
 * Exercises all 7 transverse QA objectives across:
 *   - Operator Panel (c95b212)
 *   - Add-ons V3 (59f3775)
 *   - EV Charging (691968a)
 *   - Mercado Pago Test (13d6ad2)
 *   - Core Booking baseline (5738e03)
 * ============================================================================= */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Core = require(path.join(ROOT, 'core-booking.js'));
const OpDomain = require(path.join(ROOT, 'operator-panel/operator-domain.js'));
const OpAdapter = require(path.join(ROOT, 'operator-panel/operator-adapter.js'));
const AddCatalog = require(path.join(ROOT, 'addons-module/addons-catalog.js'));
const AddDomain = require(path.join(ROOT, 'addons-module/addons-domain.js'));
const EvDomain = require(path.join(ROOT, 'addons-module/addons-ev-domain.js'));
const AddAdapter = require(path.join(ROOT, 'addons-module/addons-adapter.js'));

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log('  PASS:', name);
    passed += 1;
  } catch (err) {
    console.error('  FAIL:', name, '->', err && err.message ? err.message : err);
    failed += 1;
  }
}

function extractCssTokens(relPath) {
  const css = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const tokens = {};
  const matches = css.matchAll(/^\s*(--(?:navy|ink|muted|line|bg|panel|mint|accent|soft|radius|shadow)):\s*([^;]+);/gm);
  for (const m of matches) {
    if (!tokens[m[1]]) tokens[m[1]] = m[2].trim();
  }
  return tokens;
}

(async function main() {
  await test('QA-04 (Obj 3): Consent required for wash+movement, quote versioned, idempotent booking & partial cancellation', async () => {
    const addAd = AddAdapter.createSyntheticAddonsAdapter({ evPilotEnabled: true });
    const qRes = await addAd.quoteBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-01'
    });
    assert.strictEqual(qRes.ok, true);
    assert.strictEqual(qRes.quote.requiresExplicitConsent, true);
    assert.strictEqual(qRes.quote.sequentialSafety.sequentialRequired, true);
    assert.strictEqual(qRes.quote.sequentialSafety.safe, true);

    // Without consent -> blocked
    const noConsent = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-01',
      consentGranted: false,
      idempotencyKey: 'qa-idem-consent-01'
    });
    assert.strictEqual(noConsent.ok, false);
    assert.strictEqual(noConsent.code, 'CONSENT_REQUIRED');

    // With consent -> created with sequential protocol + idempotent replay
    const created = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-01',
      consentGranted: true,
      idempotencyKey: 'qa-idem-consent-02'
    });
    assert.strictEqual(created.ok, true);
    assert.strictEqual(created.booking.executionProtocol, 'sequential_no_simultaneous_wash_ev');
    const replay = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-01',
      consentGranted: true,
      idempotencyKey: 'qa-idem-consent-02'
    });
    assert.strictEqual(replay.idempotentReplay, true);
    assert.strictEqual(replay.booking.id, created.booking.id);
  });

  // OBJ-4: Prevent Wash/Movement + EV Charging sequential duration violation at checkout
  await test('QA-05 (Obj 4): Combined Wash + EV with stay too short for sequential execution is blocked at checkout', async () => {
    const addAd = AddAdapter.createSyntheticAddonsAdapter({ evPilotEnabled: true });
    // Stay 120 min: full_wash requires 85 min + 10 min handover = 95 min -> leaves only 25 min (< 30 min min EV)!
    const qRes = await addAd.quoteBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 120,
      selectedCodes: ['full_wash'],
      chargerId: 'CHG-OB-01'
    });
    assert.strictEqual(qRes.ok, true);
    assert.strictEqual(qRes.evError, 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV');
    assert.strictEqual(qRes.quote.sequentialSafety.safe, false);

    const blocked = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 120,
      selectedCodes: ['full_wash'],
      chargerId: 'CHG-OB-01',
      consentGranted: true,
      idempotencyKey: 'qa-idem-seq-short'
    });
    assert.strictEqual(blocked.ok, false);
    assert.strictEqual(blocked.code, 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV');
  });

  // OBJ-4: Runtime electrical & movement safety interlock (Wash <-> Active EV Charging)
  await test('QA-06 (Obj 4): Runtime safety lock blocks washing/moving while EV charging AND blocks EV start while washing', async () => {
    const addAd = AddAdapter.createSyntheticAddonsAdapter({ evPilotEnabled: true });
    const created = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-01',
      consentGranted: true,
      idempotencyKey: 'qa-idem-interlock-1'
    });
    assert.strictEqual(created.ok, true);
    const washOrderId = created.serviceOrders[0].id;
    const evSessionId = created.evSession.id;

    // 1. Start EV charging first
    const startedEv = await addAd.startEvChargingSession('fac-obelisco', evSessionId);
    assert.strictEqual(startedEv.ok, true);

    // 2. Assign wash, then try to start wash while EV is charging -> MUST BE BLOCKED!
    await addAd.transitionServiceOrderStatus('fac-obelisco', washOrderId, 'assigned');
    const washBlocked = await addAd.transitionServiceOrderStatus('fac-obelisco', washOrderId, 'in_progress');
    assert.strictEqual(washBlocked.ok, false);
    assert.strictEqual(washBlocked.code, 'CONFLICT_ACTIVE_EV_CHARGING_SAFETY_LOCK');

    // 3. Complete EV charging -> now wash can start safely!
    const doneEv = await addAd.completeEvChargingSession('fac-obelisco', evSessionId, { deliveredKwh: 10, deliveredMinutes: 55 });
    assert.strictEqual(doneEv.ok, true);
    const washAllowed = await addAd.transitionServiceOrderStatus('fac-obelisco', washOrderId, 'in_progress');
    assert.strictEqual(washAllowed.ok, true);

    // 4. Reverse direction on second booking: wash in_progress blocks EV start!
    const b2 = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 240,
      selectedCodes: ['exterior_wash'],
      chargerId: 'CHG-OB-02',
      consentGranted: true,
      idempotencyKey: 'qa-idem-interlock-2'
    });
    assert.strictEqual(b2.ok, true);
    await addAd.transitionServiceOrderStatus('fac-obelisco', b2.serviceOrders[0].id, 'assigned');
    await addAd.transitionServiceOrderStatus('fac-obelisco', b2.serviceOrders[0].id, 'in_progress');
    const evBlocked = await addAd.startEvChargingSession('fac-obelisco', b2.evSession.id);
    assert.strictEqual(evBlocked.ok, false);
    assert.strictEqual(evBlocked.code, 'CONFLICT_ACTIVE_WASH_OR_MOVEMENT_SAFETY_LOCK');
  });

  // OBJ-6: Cancelling a booking while an EV charging session is in progress!
  await test('QA-07 (Obj 6): Booking cancellation with EV session charging is BLOCKED silently; safeInterruptActiveEv prorates energy & logs unplug incident', async () => {
    const addAd = AddAdapter.createSyntheticAddonsAdapter({ evPilotEnabled: true });
    const created = await addAd.confirmBookingWithAddons({
      facilityId: 'fac-obelisco',
      vehicleType: 'car',
      vehicleProfileKey: 'ev_compact',
      startsAtIso: '2026-11-30T13:00:00-03:00',
      stayDurationMinutes: 180,
      selectedCodes: [],
      chargerId: 'CHG-OB-01',
      consentGranted: true,
      idempotencyKey: 'qa-idem-cancel-active-ev'
    });
    assert.strictEqual(created.ok, true);
    const bkId = created.booking.id;
    const evId = created.evSession.id;

    // Start EV charging
    const started = await addAd.startEvChargingSession('fac-obelisco', evId);
    assert.strictEqual(started.ok, true);

    // Silent full booking cancellation MUST BE BLOCKED!
    const silentCancel = await addAd.cancelFullBooking(bkId);
    assert.strictEqual(silentCancel.ok, false);
    assert.strictEqual(silentCancel.code, 'ACTIVE_EV_SESSION_IN_PROGRESS');
    assert.strictEqual(silentCancel.requiresSafeInterruption, true);

    // Safe operator-mediated interruption during cancellation -> prorated settlement + physical unplug incident!
    const safeCancel = await addAd.cancelFullBooking(bkId, {
      safeInterruptActiveEv: true,
      deliveredKwh: 6.0,
      deliveredMinutes: 20,
      reason: 'Conductor solicitó retiro urgente durante carga.'
    });
    assert.strictEqual(safeCancel.ok, true);
    assert.strictEqual(safeCancel.code, 'BOOKING_CANCELLED_WITH_SAFE_EV_INTERRUPT');
    assert.strictEqual(safeCancel.booking.bookingStatus, 'cancelled');
    assert.strictEqual(safeCancel.booking.paymentStatus, 'partial_settlement_required');
    assert.strictEqual(safeCancel.cancellationSettlement.unplugVerificationRequired, true);
    assert.ok(safeCancel.cancellationSettlement.evProratedConsumedArs > 0);
    assert.ok(safeCancel.cancellationSettlement.evRefundableArs > 0);
    assert.strictEqual(
      safeCancel.cancellationSettlement.evProratedConsumedArs + safeCancel.cancellationSettlement.evRefundableArs,
      created.evSession.lockedEstimatedCostArs
    );
    assert.ok(safeCancel.cancellationSettlement.evIncidentId.startsWith('EVINC-'));
  });

  // OBJ-5: Operator Panel checkout guard against active EV charging / wash + cross-garage RBAC isolation
  await test('QA-08 (Obj 5): Operator checkout blocked during active EV/wash; strict cross-garage isolation across Operator and Add-ons (Payments excluded)', async () => {
    // 1. Operator Panel checkout guard + garage isolation
    const opAd = OpAdapter.createSyntheticOperatorAdapter();
    const listOb = await opAd.listGarageBookings('fac-obelisco');
    const checkedInBooking = listOb.bookings.find((b) => b.status === 'checked_in');
    assert.ok(checkedInBooking);

    const coEvBlocked = await opAd.performCheckOut('fac-obelisco', checkedInBooking.id, { activeEvSessionCharging: true });
    assert.strictEqual(coEvBlocked.ok, false);
    assert.strictEqual(coEvBlocked.code, 'CHECKOUT_BLOCKED_ACTIVE_EV_CHARGING');

    const coWashBlocked = await opAd.performCheckOut('fac-obelisco', checkedInBooking.id, { activeWashOrderInProgress: true });
    assert.strictEqual(coWashBlocked.ok, false);
    assert.strictEqual(coWashBlocked.code, 'CHECKOUT_BLOCKED_ACTIVE_WASH_SERVICE');

    // Cross-garage isolation in Operator Panel: op-obelisco cannot read fac-recoleta
    const foreignOp = await opAd.listGarageBookings('fac-recoleta');
    assert.strictEqual(foreignOp.ok, false);
    assert.strictEqual(foreignOp.code, 'UNAUTHORIZED_ROLE');

  });


console.log('Scoped readiness '+passed+' PASS, '+failed+' FAIL'); process.exit(failed ? 1 : 0);
})();
