/* =============================================================================
 * parkFinder — EV Charging Extension (PF-D29 / V31-C02 · Antigravity Pilot)
 * addons-ev-domain.js — Pure EV charger resource, interval conflict,
 *                       energy/time estimation & metrics domain logic
 *
 * All calculations are deterministic, synthetic, and explicitly labeled as
 * illustrative estimates (no physical charger OCPP telemetry or real billing).
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const catalog = require('./addons-catalog.js');
    module.exports = factory(catalog);
  } else {
    root.ParkFinderEvDomain = factory(root.ParkFinderAddonsCatalog);
  }
}(typeof self !== 'undefined' ? self : this, function (Catalog) {
  'use strict';

  const CHARGING_EFFICIENCY = 0.90; // Explicit illustrative assumption (90% AC/DC transfer)
  const CONNECTION_BUFFER_MIN = 5;  // Explicit 5 min plug-in / unplug margin
  const MIN_EV_STAY_MINUTES = 30;
  const OPERATING_WINDOW_HOURS = 12;

  const EV_SESSION_TRANSITIONS = {
    reserved: ['charging', 'cancelled'],
    charging: ['completed', 'interrupted'],
    completed: [],
    interrupted: [],
    cancelled: []
  };

  function intervalsOverlap(startA, endA, startB, endB) {
    const a0 = new Date(startA).getTime();
    const a1 = new Date(endA).getTime();
    const b0 = new Date(startB).getTime();
    const b1 = new Date(endB).getTime();
    if ([a0, a1, b0, b1].some(Number.isNaN)) return false;
    // Half-open [start, end) overlap check (consistent with ParkFinder R02)
    return a0 < b1 && b0 < a1;
  }

  function addMinutesIsoBA(startIso, minutes) {
    const ms = new Date(startIso).getTime() + Number(minutes || 0) * 60000;
    const baMs = ms - 3 * 60 * 60 * 1000;
    const d = new Date(baMs);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00-03:00`;
  }

  function isElectricVehicle(vehicleProfile) {
    return Boolean(vehicleProfile && (vehicleProfile.powertrain === 'bev' || vehicleProfile.powertrain === 'phev'));
  }

  function isConnectorCompatible(vehicleProfile, charger) {
    if (!isElectricVehicle(vehicleProfile) || !charger) return false;
    const accepted = Catalog.EV_CONNECTOR_COMPATIBILITY[vehicleProfile.connectorType] || [];
    return accepted.indexOf(charger.connectorType) !== -1;
  }

  function canTransitionEvSession(fromStatus, toStatus) {
    const allowed = EV_SESSION_TRANSITIONS[fromStatus] || [];
    return allowed.indexOf(toStatus) !== -1;
  }

  /**
   * Deterministic illustrative energy, duration, SoC, and cost estimator.
   * Explicitly returns assumptions so UI and API never hide estimation limits.
   */
  function estimateEvCharging(charger, vehicleProfile, stayDurationMinutes) {
    const stayMin = Math.max(0, Number(stayDurationMinutes || 0));
    const usableMin = Math.max(0, stayMin - CONNECTION_BUFFER_MIN);

    if (!charger || !isElectricVehicle(vehicleProfile) || !isConnectorCompatible(vehicleProfile, charger)) {
      return null;
    }

    const vehicleMaxKw = charger.currentType === 'DC'
      ? Number(vehicleProfile.maxDcKw || 0)
      : Number(vehicleProfile.maxAcKw || 0);
    const nominalKw = Number(charger.nominalKw || 0);
    const rawCapKw = Math.min(nominalKw, vehicleMaxKw);
    const effectiveKw = Number((rawCapKw * CHARGING_EFFICIENCY).toFixed(2));

    const batteryKwh = Number(vehicleProfile.batteryKwh || 40);
    const startSoc = Math.max(0, Math.min(99, Number(vehicleProfile.currentSocPct != null ? vehicleProfile.currentSocPct : 30)));
    const targetSoc = Math.max(startSoc, Math.min(100, Number(vehicleProfile.targetSocPct != null ? vehicleProfile.targetSocPct : 80)));

    const neededKwh = Math.max(0, ((targetSoc - startSoc) / 100) * batteryKwh);
    const maxDeliverableKwh = effectiveKw > 0 ? effectiveKw * (usableMin / 60) : 0;
    const estimatedKwh = Number(Math.min(neededKwh, maxDeliverableKwh).toFixed(1));

    const estimatedChargeMinutes = effectiveKw > 0
      ? Math.min(usableMin, Math.max(1, Math.ceil((estimatedKwh / effectiveKw) * 60)))
      : 0;

    const estimatedEndSocPct = Math.min(100, Math.round(startSoc + (estimatedKwh / batteryKwh) * 100));
    const pricePerKwhArs = Number(charger.pricePerKwhArs || 0);
    const sessionFeeArs = Number(charger.sessionFeeArs || 0);
    const estimatedCostArs = Math.round(estimatedKwh * pricePerKwhArs + sessionFeeArs);

    return {
      chargerId: charger.id,
      linkedBayLabel: charger.linkedBayLabel,
      connectorType: charger.connectorType,
      currentType: charger.currentType,
      nominalKw: nominalKw,
      vehicleMaxKw: vehicleMaxKw,
      effectiveKw: effectiveKw,
      efficiencyFactor: CHARGING_EFFICIENCY,
      connectionBufferMin: CONNECTION_BUFFER_MIN,
      startSocPct: startSoc,
      targetSocPct: targetSoc,
      estimatedEndSocPct: estimatedEndSocPct,
      estimatedKwh: estimatedKwh,
      estimatedChargeMinutes: estimatedChargeMinutes,
      pricePerKwhArs: pricePerKwhArs,
      sessionFeeArs: sessionFeeArs,
      estimatedCostArs: estimatedCostArs,
      simulatedEstimate: true,
      assumptions: [
        'efficiency_90_pct',
        'power_capped_by_min_charger_and_vehicle',
        'flat_curve_no_taper_above_80_pct',
        'synthetic_illustrative_no_physical_meter'
      ]
    };
  }

  /**
   * Evaluates whether a specific identifiable charger and its linked bay are
   * compatible and conflict-free for the requested [startsAtIso, endsAtIso).
   */
  function evaluateChargerEligibility(params) {
    const charger = params.charger;
    const vehicleProfile = params.vehicleProfile;
    const startsAtIso = params.startsAtIso;
    const stayDurationMinutes = Number(params.stayDurationMinutes || 0);
    const endsAtIso = params.endsAtIso || addMinutesIsoBA(startsAtIso, stayDurationMinutes);
    const evSessions = Array.isArray(params.evSessions) ? params.evSessions : [];
    const evPilotEnabled = Boolean(params.evPilotEnabled);

    if (!evPilotEnabled) {
      return { eligible: false, reasonCode: 'EV_PILOT_DISABLED', estimate: null };
    }

    if (!charger) {
      return { eligible: false, reasonCode: 'CHARGER_NOT_FOUND', estimate: null };
    }

    if (charger.operationalStatus === 'out_of_service') {
      return { eligible: false, reasonCode: 'CHARGER_OUT_OF_SERVICE', estimate: null };
    }

    if (!isElectricVehicle(vehicleProfile)) {
      return { eligible: false, reasonCode: 'VEHICLE_NOT_EV', estimate: null };
    }

    if (Array.isArray(charger.supportedVehicleTypes) && charger.supportedVehicleTypes.indexOf(vehicleProfile.vehicleType) === -1) {
      return { eligible: false, reasonCode: 'BAY_VEHICLE_INCOMPATIBLE', estimate: null };
    }

    if (vehicleProfile.heightM && charger.maxHeightM && vehicleProfile.heightM > charger.maxHeightM) {
      return { eligible: false, reasonCode: 'BAY_HEIGHT_INCOMPATIBLE', estimate: null };
    }

    if (!isConnectorCompatible(vehicleProfile, charger)) {
      return { eligible: false, reasonCode: 'CONNECTOR_INCOMPATIBLE', estimate: null };
    }

    if (stayDurationMinutes < MIN_EV_STAY_MINUTES) {
      return { eligible: false, reasonCode: 'STAY_TOO_SHORT_FOR_EV', estimate: null };
    }

    // Check interval conflicts against all active (reserved | charging) sessions on this charger
    const conflict = evSessions.find((s) =>
      s.chargerId === charger.id &&
      (s.status === 'reserved' || s.status === 'charging') &&
      intervalsOverlap(startsAtIso, endsAtIso, s.startsAt, s.endsAt)
    );
    if (conflict) {
      return {
        eligible: false,
        reasonCode: 'CHARGER_INTERVAL_CONFLICT',
        conflictingSessionId: conflict.id,
        conflictingBookingCode: conflict.bookingCode,
        estimate: null
      };
    }

    const estimate = estimateEvCharging(charger, vehicleProfile, stayDurationMinutes);
    if (!estimate || estimate.effectiveKw <= 0) {
      return { eligible: false, reasonCode: 'CONNECTOR_INCOMPATIBLE', estimate: null };
    }

    return {
      eligible: true,
      reasonCode: 'ELIGIBLE',
      estimate: estimate
    };
  }

  /**
   * Computes live charger display status for the operator fleet view.
   */
  function deriveChargerLiveStatus(charger, evSessions, referenceNowIso) {
    if (!charger) return 'out_of_service';
    if (charger.operationalStatus === 'out_of_service') return 'out_of_service';
    const activeCharging = (evSessions || []).find((s) => s.chargerId === charger.id && s.status === 'charging');
    if (activeCharging) return 'charging';
    const hasReserved = (evSessions || []).find((s) =>
      s.chargerId === charger.id &&
      s.status === 'reserved' &&
      (!referenceNowIso || new Date(s.endsAt).getTime() > new Date(referenceNowIso).getTime())
    );
    if (hasReserved) return 'reserved';
    return 'available';
  }

  /**
   * Computes EV utilization & service metrics with N/A safety on zero denominators.
   */
  function computeEvMetrics(chargers, evSessions, evIncidents) {
    const safeChargers = Array.isArray(chargers) ? chargers : [];
    const safeSessions = Array.isArray(evSessions) ? evSessions : [];
    const safeIncidents = Array.isArray(evIncidents) ? evIncidents : [];

    const operationalChargers = safeChargers.filter((c) => c.operationalStatus !== 'out_of_service');
    const outOfServiceChargers = safeChargers.filter((c) => c.operationalStatus === 'out_of_service');

    const activeOrDone = safeSessions.filter((s) => s.status !== 'cancelled');
    const completed = safeSessions.filter((s) => s.status === 'completed');
    const interrupted = safeSessions.filter((s) => s.status === 'interrupted');
    const chargingNow = safeSessions.filter((s) => s.status === 'charging');
    const reserved = safeSessions.filter((s) => s.status === 'reserved');

    const totalChargingHours = safeSessions
      .filter((s) => s.status === 'charging' || s.status === 'completed' || s.status === 'interrupted')
      .reduce((acc, s) => {
        const mins = s.deliveredMinutes != null ? s.deliveredMinutes : (s.estimatedChargeMinutes || 0);
        return acc + Math.max(0, Number(mins)) / 60;
      }, 0);

    const operationalChargerHours = operationalChargers.length * OPERATING_WINDOW_HOURS;
    const chargerUtilizationPct = operationalChargerHours > 0
      ? Number(((totalChargingHours / operationalChargerHours) * 100).toFixed(1))
      : null;

    const totalEstimatedKwh = Number(
      activeOrDone.reduce((acc, s) => acc + Number(s.deliveredKwh != null ? s.deliveredKwh : (s.estimatedKwh || 0)), 0).toFixed(1)
    );

    const estimatedEvRevenueArs = activeOrDone.reduce((acc, s) => acc + Number(s.lockedEstimatedCostArs || 0), 0);

    const finishedSessions = completed.length + interrupted.length;
    const completionSuccessPct = finishedSessions > 0
      ? Number(((completed.length / finishedSessions) * 100).toFixed(1))
      : null;

    const evIncidentRatePct = activeOrDone.length > 0
      ? Number(((safeIncidents.length / activeOrDone.length) * 100).toFixed(1))
      : null;

    return {
      provenance: 'synthetic_ev_pilot_only',
      totalChargers: safeChargers.length,
      operationalChargers: operationalChargers.length,
      outOfServiceChargers: outOfServiceChargers.length,
      chargingNowCount: chargingNow.length,
      reservedCount: reserved.length,
      completedCount: completed.length,
      interruptedCount: interrupted.length,
      totalActiveOrDoneSessions: activeOrDone.length,
      totalChargingHours: Number(totalChargingHours.toFixed(2)),
      operationalChargerHours: operationalChargerHours,
      chargerUtilizationPct: chargerUtilizationPct,
      completionSuccessPct: completionSuccessPct,
      evIncidentRatePct: evIncidentRatePct,
      totalEstimatedKwh: totalEstimatedKwh,
      estimatedEvRevenueArs: estimatedEvRevenueArs,
      externalCollectedArs: null // Mercado Pago disabled (PF-D30)
    };
  }

  const WASH_EV_HANDOVER_BUFFER_MIN = 10; // Mandatory unplug/reposition handover between wash and EV charging

  /**
   * Cross-module electrical & physical safety guard:
   * Washing/moving a vehicle and energizing an EV charger MUST NEVER overlap.
   * When both are combined in one stay, sequential execution + handover buffer must fit.
   */
  function evaluateWashEvSequentialSafety(params) {
    const p = params || {};
    const cleaningItems = Array.isArray(p.selectedCleaningItems) ? p.selectedCleaningItems : [];
    const evEstimate = p.evEstimate || null;
    const stayDurationMinutes = Number(p.stayDurationMinutes || 0);

    if (cleaningItems.length === 0 || !evEstimate) {
      return {
        sequentialRequired: false,
        safe: true,
        code: 'NO_COMBINED_WASH_EV',
        requiredSequentialMinutes: 0,
        stayDurationMinutes: stayDurationMinutes,
        protocol: 'single_service_or_parking_only'
      };
    }

    const cleaningSequentialMin = cleaningItems.reduce(
      (sum, item) => sum + Number(item.requiredStayMin || item.durationMin || 0),
      0
    );
    const evMinutes = Number(evEstimate.estimatedChargeMinutes || 0);
    const requiredSequentialMinutes = cleaningSequentialMin + evMinutes + WASH_EV_HANDOVER_BUFFER_MIN;
    const safe = stayDurationMinutes >= requiredSequentialMinutes;

    return {
      sequentialRequired: true,
      safe: safe,
      code: safe ? 'SEQUENTIAL_PROTOCOL_VALID' : 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV',
      cleaningMinutes: cleaningSequentialMin,
      evMinutes: evMinutes,
      handoverBufferMinutes: WASH_EV_HANDOVER_BUFFER_MIN,
      requiredSequentialMinutes: requiredSequentialMinutes,
      stayDurationMinutes: stayDurationMinutes,
      protocol: 'sequential_no_simultaneous_wash_ev'
    };
  }

  /**
   * Computes prorated EV energy settlement vs refundable amount when a booking
   * is cancelled while an EV charging session is actively energizing.
   */
  function evaluateActiveEvCancellationSettlement(params) {
    const p = params || {};
    const session = p.session;
    if (!session) return { ok: false, code: 'EV_SESSION_NOT_FOUND' };
    const lockedCostArs = Math.max(0, Math.round(Number(session.lockedEstimatedCostArs || 0)));
    const lockedRateArs = Math.max(0, Number(session.lockedPricePerKwhArs || 0));
    const estKwh = Math.max(0.1, Number(session.estimatedKwh || 0.1));
    const deliveredKwh = p.deliveredKwh != null
      ? Math.max(0, Number(Number(p.deliveredKwh).toFixed(1)))
      : Number((estKwh * 0.35).toFixed(1));
    const deliveredMinutes = p.deliveredMinutes != null
      ? Math.max(1, Math.round(Number(p.deliveredMinutes)))
      : Math.max(5, Math.round(Number(session.estimatedChargeMinutes || 30) * 0.35));
    const proratedEvChargeArs = Math.min(lockedCostArs, Math.round(deliveredKwh * lockedRateArs));
    const refundableEvArs = Math.max(0, lockedCostArs - proratedEvChargeArs);

    return {
      ok: true,
      deliveredKwh: deliveredKwh,
      deliveredMinutes: deliveredMinutes,
      lockedEstimatedCostArs: lockedCostArs,
      proratedEvChargeArs: proratedEvChargeArs,
      refundableEvArs: refundableEvArs,
      unplugVerificationRequired: true
    };
  }

  return {
    CHARGING_EFFICIENCY: CHARGING_EFFICIENCY,
    CONNECTION_BUFFER_MIN: CONNECTION_BUFFER_MIN,
    MIN_EV_STAY_MINUTES: MIN_EV_STAY_MINUTES,
    WASH_EV_HANDOVER_BUFFER_MIN: WASH_EV_HANDOVER_BUFFER_MIN,
    EV_SESSION_TRANSITIONS: EV_SESSION_TRANSITIONS,
    intervalsOverlap: intervalsOverlap,
    addMinutesIsoBA: addMinutesIsoBA,
    isElectricVehicle: isElectricVehicle,
    isConnectorCompatible: isConnectorCompatible,
    canTransitionEvSession: canTransitionEvSession,
    estimateEvCharging: estimateEvCharging,
    evaluateChargerEligibility: evaluateChargerEligibility,
    deriveChargerLiveStatus: deriveChargerLiveStatus,
    computeEvMetrics: computeEvMetrics,
    evaluateWashEvSequentialSafety: evaluateWashEvSequentialSafety,
    evaluateActiveEvCancellationSettlement: evaluateActiveEvCancellationSettlement
  };
}));
