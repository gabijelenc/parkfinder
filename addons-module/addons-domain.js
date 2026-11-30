/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity Independent Module · PF-D29)
 * addons-domain.js — Pure business rules (AC-ADD-01 through AC-ADD-07)
 *
 * Deterministic & testable in both Node.js and Browser.
 * Authoritative slot locking, quote signing, consent persistence, and RLS MUST
 * be enforced server-side in Supabase SECURITY DEFINER RPCs by Codex.
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const catalog = require('./addons-catalog.js');
    module.exports = factory(catalog);
  } else {
    root.ParkFinderAddonsDomain = factory(root.ParkFinderAddonsCatalog);
  }
}(typeof self !== 'undefined' ? self : this, function (Catalog) {
  'use strict';

  const VEHICLE_PARKING_FACTORS = {
    motorcycle: 0.65,
    car: 1.0,
    suv: 1.3,
    van: 1.55
  };

  const SERVICE_TRANSITIONS = {
    requested: ['assigned', 'cancelled'],
    assigned: ['in_progress', 'delayed', 'cancelled'],
    in_progress: ['completed', 'delayed', 'incomplete'],
    delayed: ['in_progress', 'completed', 'incomplete', 'cancelled'],
    completed: [],
    incomplete: [],
    cancelled: []
  };

  function isOperatorAuthorized(actor, facilityId) {
    if (!actor || !facilityId) return false;
    if (['operator', 'owner', 'admin'].indexOf(actor.role) === -1) return false;
    if (actor.role === 'admin') return true;
    return Array.isArray(actor.assignedFacilityIds) && actor.assignedFacilityIds.indexOf(facilityId) !== -1;
  }

  function computeParkingEstimateArs(facility, vehicleType, stayDurationMinutes) {
    const baseRate = Number(facility && facility.baseHourlyRateArs) || 0;
    const factor = VEHICLE_PARKING_FACTORS[vehicleType] || 1.0;
    const hours = Math.max(0, Number(stayDurationMinutes || 0) / 60);
    return Math.round(baseRate * hours * factor);
  }

  function computeServicePriceArs(offering, blueprint, vehicleType) {
    const base = Number(offering && offering.priceArs != null ? offering.priceArs : (blueprint ? blueprint.defaultPriceArs : 0));
    const factor = (blueprint && blueprint.vehiclePriceFactors && blueprint.vehiclePriceFactors[vehicleType]) || 1.0;
    return Math.round(base * factor);
  }

  /**
   * AC-ADD-01: Checks whether a facility offering is active, implemented,
   * compatible with the vehicle, fits inside the stay duration (+ buffer),
   * and has at least 1 available slot in its separate service resource pool.
   */
  function evaluateOfferingEligibility(params) {
    const offering = params.offering;
    const blueprint = params.blueprint || Catalog.getBlueprint(offering && offering.serviceCode);
    const vehicleType = params.vehicleType;
    const stayDurationMinutes = Number(params.stayDurationMinutes || 0);
    const availableSlots = Number(offering ? (offering.totalSlots - (offering.usedSlots || 0)) : 0);

    if (!blueprint || !blueprint.implemented) {
      return { eligible: false, reasonCode: 'NOT_IMPLEMENTED_V31', requiredStayMin: null, availableSlots: 0, priceArs: null };
    }

    if (!offering || !offering.enabled) {
      return { eligible: false, reasonCode: 'DISABLED_IN_FACILITY', requiredStayMin: null, availableSlots: 0, priceArs: null };
    }

    const durationMin = Number(offering.durationMin || blueprint.defaultDurationMin);
    const bufferMin = Number(offering.bufferMin != null ? offering.bufferMin : blueprint.bufferMin);
    const requiredStayMin = durationMin + bufferMin;
    const priceArs = computeServicePriceArs(offering, blueprint, vehicleType);

    if (blueprint.supportedVehicles.indexOf(vehicleType) === -1) {
      return {
        eligible: false,
        reasonCode: 'VEHICLE_UNSUPPORTED',
        requiredStayMin: requiredStayMin,
        durationMin: durationMin,
        availableSlots: Math.max(0, availableSlots),
        priceArs: priceArs
      };
    }

    if (stayDurationMinutes < requiredStayMin) {
      return {
        eligible: false,
        reasonCode: 'STAY_TOO_SHORT',
        requiredStayMin: requiredStayMin,
        durationMin: durationMin,
        availableSlots: Math.max(0, availableSlots),
        priceArs: priceArs
      };
    }

    if (availableSlots <= 0) {
      return {
        eligible: false,
        reasonCode: 'NO_SERVICE_SLOT',
        requiredStayMin: requiredStayMin,
        durationMin: durationMin,
        availableSlots: 0,
        priceArs: priceArs
      };
    }

    return {
      eligible: true,
      reasonCode: 'ELIGIBLE',
      requiredStayMin: requiredStayMin,
      durationMin: durationMin,
      availableSlots: availableSlots,
      priceArs: priceArs
    };
  }

  /**
   * AC-ADD-02 / V3-C07: Anti-duplication rule based on atomic components.
   * Ensures overlapping components (e.g., full_wash vs exterior_wash or
   * interior_vacuum) can NEVER be combined or charged twice.
   */
  function toggleSelectionAntiDuplicate(currentCodes, targetCode) {
    const current = Array.isArray(currentCodes) ? currentCodes.slice() : [];
    const targetBp = Catalog.getBlueprint(targetCode);
    if (!targetBp || !targetBp.implemented) {
      return { selectedCodes: current, removedCodes: [], overlapEvent: null };
    }

    // Deselecting if already selected
    if (current.indexOf(targetCode) !== -1) {
      return {
        selectedCodes: current.filter((c) => c !== targetCode),
        removedCodes: [],
        overlapEvent: null
      };
    }

    const targetComponents = new Set(targetBp.components || []);
    const removedCodes = [];
    const keptCodes = [];

    current.forEach((code) => {
      const bp = Catalog.getBlueprint(code);
      const hasOverlap = bp && (bp.components || []).some((comp) => targetComponents.has(comp));
      if (hasOverlap) {
        removedCodes.push(code);
      } else {
        keptCodes.push(code);
      }
    });

    keptCodes.push(targetCode);

    let overlapEvent = null;
    if (removedCodes.length > 0) {
      overlapEvent = targetCode === 'full_wash' ? 'full_replaced_sub' : 'sub_replaced_full';
    }

    return {
      selectedCodes: keptCodes,
      removedCodes: removedCodes,
      overlapEvent: overlapEvent
    };
  }

  /**
   * Validates that a selection contains zero duplicate atomic components.
   */
  function hasDuplicateComponents(selectedCodes) {
    const seen = new Set();
    for (const code of (selectedCodes || [])) {
      const bp = Catalog.getBlueprint(code);
      if (!bp) continue;
      for (const comp of (bp.components || [])) {
        if (seen.has(comp)) return true;
        seen.add(comp);
      }
    }
    return false;
  }

  function buildInputFingerprint(facilityId, vehicleType, stayDurationMinutes, selectedCodes) {
    const sorted = (selectedCodes || []).slice().sort().join('+');
    return `${facilityId}|${vehicleType}|${stayDurationMinutes}|${sorted}`;
  }

  /**
   * AC-ADD-02: Builds a transparent, versioned quote breaking down parking vs
   * optional services, required consent flags, and total stay fit check.
   */
  function calculateVersionedQuote(params) {
    const facility = params.facility;
    const offerings = Array.isArray(params.offerings) ? params.offerings : [];
    const vehicleType = params.vehicleType;
    const stayDurationMinutes = Number(params.stayDurationMinutes || 0);
    const requestedCodes = Array.isArray(params.selectedCodes) ? params.selectedCodes : [];
    const quoteVersion = Number(params.quoteVersion || 1);

    const parkingSubtotalArs = computeParkingEstimateArs(facility, vehicleType, stayDurationMinutes);

    // Filter out any unimplemented, duplicate, or ineligible selections cleanly
    const cleanSelected = [];
    const droppedReasons = [];
    let requiresAccessConsent = false;
    let requiresMovementConsent = false;
    let totalServiceDurationMin = 0;

    requestedCodes.forEach((code) => {
      const bp = Catalog.getBlueprint(code);
      const off = offerings.find((o) => o.serviceCode === code);
      const elig = evaluateOfferingEligibility({
        offering: off,
        blueprint: bp,
        vehicleType: vehicleType,
        stayDurationMinutes: stayDurationMinutes
      });
      if (!elig.eligible) {
        droppedReasons.push({ serviceCode: code, reasonCode: elig.reasonCode });
        return;
      }
      // Enforce zero duplicate components defensively
      if (hasDuplicateComponents(cleanSelected.map((x) => x.serviceCode).concat([code]))) {
        droppedReasons.push({ serviceCode: code, reasonCode: 'DUPLICATE_COMPONENT' });
        return;
      }
      cleanSelected.push({
        serviceCode: code,
        components: bp.components.slice(),
        resourcePoolType: bp.resourcePoolType,
        durationMin: elig.durationMin,
        requiredStayMin: elig.requiredStayMin,
        priceArs: elig.priceArs,
        requiresVehicleAccessConsent: bp.requiresVehicleAccessConsent,
        requiresVehicleMovementConsent: bp.requiresVehicleMovementConsent
      });
      totalServiceDurationMin += elig.durationMin;
      if (bp.requiresVehicleAccessConsent) requiresAccessConsent = true;
      if (bp.requiresVehicleMovementConsent) requiresMovementConsent = true;
    });

    const cleaningAddonsSubtotalArs = cleanSelected.reduce((sum, item) => sum + item.priceArs, 0);
    const evEstimate = params.evEstimate || null;
    const evChargingSubtotalArs = evEstimate ? Number(evEstimate.estimatedCostArs || 0) : 0;
    const addonsSubtotalArs = cleaningAddonsSubtotalArs + evChargingSubtotalArs;
    const grandTotalArs = parkingSubtotalArs + addonsSubtotalArs;
    const requiresExplicitConsent = requiresAccessConsent || requiresMovementConsent;
    const selectedCodes = cleanSelected.map((x) => x.serviceCode);

    // Cross-module safety check: wash/movement and EV charging must execute sequentially (+10 min handover)
    const washRequiredMin = cleanSelected.reduce((sum, item) => sum + Number(item.requiredStayMin || item.durationMin || 0), 0);
    const evRequiredMin = evEstimate ? Number(evEstimate.estimatedChargeMinutes || 0) : 0;
    const handoverBufferMin = (cleanSelected.length > 0 && evEstimate) ? 10 : 0;
    const requiredSequentialMinutes = (cleanSelected.length > 0 && evEstimate)
      ? (washRequiredMin + evRequiredMin + handoverBufferMin)
      : Math.max(washRequiredMin, evRequiredMin);
    const sequentialSafety = {
      sequentialRequired: Boolean(cleanSelected.length > 0 && evEstimate),
      safe: !(cleanSelected.length > 0 && evEstimate) || Number(stayDurationMinutes || 0) >= requiredSequentialMinutes,
      code: (cleanSelected.length > 0 && evEstimate && Number(stayDurationMinutes || 0) < requiredSequentialMinutes)
        ? 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV'
        : ((cleanSelected.length > 0 && evEstimate) ? 'SEQUENTIAL_PROTOCOL_VALID' : 'NO_COMBINED_WASH_EV'),
      requiredSequentialMinutes: requiredSequentialMinutes,
      stayDurationMinutes: Number(stayDurationMinutes || 0),
      protocol: (cleanSelected.length > 0 && evEstimate) ? 'sequential_no_simultaneous_wash_ev' : 'single_service_or_parking_only'
    };

    return {
      quoteId: `Q-ADD-${quoteVersion}-${facility ? facility.slug : 'fac'}`,
      quoteVersion: quoteVersion,
      fingerprint: buildInputFingerprint(
        facility ? facility.id : '',
        vehicleType,
        stayDurationMinutes,
        selectedCodes.concat(evEstimate ? [`ev:${evEstimate.chargerId}`] : [])
      ),
      currency: 'ARS',
      parkingSubtotalArs: parkingSubtotalArs,
      cleaningAddonsSubtotalArs: cleaningAddonsSubtotalArs,
      evChargingSubtotalArs: evChargingSubtotalArs,
      addonsSubtotalArs: addonsSubtotalArs,
      grandTotalArs: grandTotalArs,
      selectedItems: cleanSelected,
      selectedCodes: selectedCodes,
      evEstimate: evEstimate,
      droppedReasons: droppedReasons,
      totalServiceDurationMin: totalServiceDurationMin,
      sequentialSafety: sequentialSafety,
      requiresExplicitConsent: requiresExplicitConsent,
      requiresAccessConsent: requiresAccessConsent,
      requiresMovementConsent: requiresMovementConsent,
      simulated: true
    };
  }

  function canTransitionServiceStatus(fromStatus, toStatus) {
    const allowed = SERVICE_TRANSITIONS[fromStatus] || [];
    return allowed.indexOf(toStatus) !== -1;
  }

  /**
   * AC-ADD-07: Computes synthetic pilot metrics with zero-denominator N/A safety.
   */
  function computePilotKpis(bookings, serviceOrders, serviceIncidents) {
    const safeBookings = Array.isArray(bookings) ? bookings : [];
    const safeOrders = Array.isArray(serviceOrders) ? serviceOrders : [];
    const safeIncidents = Array.isArray(serviceIncidents) ? serviceIncidents : [];

    const activeOrCompletedBookings = safeBookings.filter((b) => b.bookingStatus !== 'cancelled');
    const bookingsWithActiveService = activeOrCompletedBookings.filter((b) =>
      safeOrders.some((o) => o.bookingId === b.id && o.status !== 'cancelled')
    );

    const attachRatePct = activeOrCompletedBookings.length > 0
      ? Number(((bookingsWithActiveService.length / activeOrCompletedBookings.length) * 100).toFixed(1))
      : null;

    const activeOrders = safeOrders.filter((o) => o.status !== 'cancelled');
    const incrementalEstimatedArs = activeOrders.reduce((sum, o) => sum + Number(o.priceArs || 0), 0);

    const terminalOrders = safeOrders.filter((o) => o.status === 'completed' || o.status === 'incomplete' || o.status === 'delayed');
    const onTimeCompleted = safeOrders.filter((o) => o.status === 'completed' && !o.wasDelayed);
    const onTimeCompletionPct = terminalOrders.length > 0
      ? Number(((onTimeCompleted.length / terminalOrders.length) * 100).toFixed(1))
      : null;

    const incidentRatePct = activeOrders.length > 0
      ? Number(((safeIncidents.length / activeOrders.length) * 100).toFixed(1))
      : null;

    const byService = {};
    Catalog.listImplementedBlueprints().forEach((bp) => {
      const matching = activeOrders.filter((o) => o.serviceCode === bp.code);
      byService[bp.code] = {
        count: matching.length,
        estimatedArs: matching.reduce((sum, o) => sum + Number(o.priceArs || 0), 0)
      };
    });

    return {
      provenance: 'synthetic_simulated_pilot_only',
      denominators: {
        eligibleBookings: activeOrCompletedBookings.length,
        bookingsWithService: bookingsWithActiveService.length,
        activeServiceOrders: activeOrders.length,
        terminalServiceOrders: terminalOrders.length,
        onTimeCompletedOrders: onTimeCompleted.length,
        totalServiceIncidents: safeIncidents.length
      },
      attachRatePct: attachRatePct,
      incrementalEstimatedArs: incrementalEstimatedArs,
      onTimeCompletionPct: onTimeCompletionPct,
      incidentRatePct: incidentRatePct,
      byService: byService,
      externalCollectedArs: null // Mercado Pago disabled (PF-D30)
    };
  }

  return {
    VEHICLE_PARKING_FACTORS: VEHICLE_PARKING_FACTORS,
    SERVICE_TRANSITIONS: SERVICE_TRANSITIONS,
    isOperatorAuthorized: isOperatorAuthorized,
    computeParkingEstimateArs: computeParkingEstimateArs,
    computeServicePriceArs: computeServicePriceArs,
    evaluateOfferingEligibility: evaluateOfferingEligibility,
    toggleSelectionAntiDuplicate: toggleSelectionAntiDuplicate,
    hasDuplicateComponents: hasDuplicateComponents,
    buildInputFingerprint: buildInputFingerprint,
    calculateVersionedQuote: calculateVersionedQuote,
    canTransitionServiceStatus: canTransitionServiceStatus,
    computePilotKpis: computePilotKpis
  };
}));
