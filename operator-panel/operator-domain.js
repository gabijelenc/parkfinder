/* =============================================================================
 * parkFinder — Sprint 3B · Operator Panel (Antigravity Independent Module)
 * operator-domain.js — Pure operational rules, validation, state machine & KPIs
 *
 * All business rules here are deterministic and testable in Node.js and Browser.
 * IMPORTANT: In production integration with Codex, authoritative authorization,
 * state transition locks, and idempotency MUST be enforced server-side in
 * Supabase SECURITY DEFINER RPCs and RLS policies.
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ParkFinderOperatorDomain = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GRACE_PERIOD_MINUTES = 15; // R06 proposed demo default
  const EARLY_ADMISSION_MINUTES = 30; // Proposed early check-in tolerance
  const OPERATING_WINDOW_HOURS = 12; // Operational shift window for daily utilization denominator

  const ALLOWED_STATUSES = [
    'pending_payment',
    'confirmed',
    'checked_in',
    'completed',
    'cancelled',
    'expired',
    'no_show'
  ];

  // Explicit state transition map (V3-S03 / AC-OP-02 / AC-OP-03)
  const ALLOWED_TRANSITIONS = {
    pending_payment: ['confirmed', 'cancelled', 'expired'],
    confirmed: ['checked_in', 'cancelled', 'no_show'],
    checked_in: ['completed'],
    completed: [],
    cancelled: [],
    expired: [],
    no_show: []
  };

  function normalizeBookingCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function diffMinutes(startIso, endIso) {
    const s = new Date(startIso).getTime();
    const e = new Date(endIso).getTime();
    if (Number.isNaN(s) || Number.isNaN(e)) return null;
    return Math.round((e - s) / 60000);
  }

  function canTransition(fromStatus, toStatus) {
    const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
    return allowed.indexOf(toStatus) !== -1;
  }

  function isOperatorAuthorizedForFacility(actor, facilityId) {
    if (!actor || !facilityId) return false;
    const allowedRoles = ['operator', 'owner', 'admin'];
    if (allowedRoles.indexOf(actor.role) === -1) return false;
    if (actor.role === 'admin') return true;
    const assigned = Array.isArray(actor.assignedFacilityIds) ? actor.assignedFacilityIds : [];
    return assigned.indexOf(facilityId) !== -1;
  }

  function getOverstayMinutes(booking, referenceNowIso) {
    if (!booking) return 0;
    if (booking.status === 'checked_in') {
      const refEnd = referenceNowIso || new Date().toISOString();
      const extra = diffMinutes(booking.endsAt, refEnd);
      return extra !== null && extra > 0 ? extra : 0;
    }
    if (booking.status === 'completed' && booking.checkedOutAt) {
      const extra = diffMinutes(booking.endsAt, booking.checkedOutAt);
      return extra !== null && extra > 0 ? extra : 0;
    }
    return 0;
  }

  function isGracePeriodElapsed(booking, referenceNowIso) {
    if (!booking || booking.status !== 'confirmed') return false;
    const elapsed = diffMinutes(booking.startsAt, referenceNowIso);
    return elapsed !== null && elapsed >= GRACE_PERIOD_MINUTES;
  }

  /**
   * Validates a booking code against operator scope, booking state, compatibility,
   * and admission window (AC-OP-01, AC-OP-02, AC-OP-03).
   */
  function evaluateAdmission(params) {
    const actor = params.actor;
    const facility = params.facility;
    const rawCode = params.code;
    const booking = params.booking; // resolved booking across catalog (if found)
    const nowIso = params.nowIso;

    if (!facility || !isOperatorAuthorizedForFacility(actor, facility.id)) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'UNAUTHORIZED_ROLE',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: null
      };
    }

    const normalized = normalizeBookingCode(rawCode);
    if (!normalized) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'EMPTY_CODE',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: null
      };
    }

    if (!booking) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'BOOKING_NOT_FOUND',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: null
      };
    }

    // Strict facility isolation (AC-OP-01 / AC-OP-02): do NOT expose full foreign booking payload
    if (booking.facilityId !== facility.id) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'FOREIGN_FACILITY',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: {
          bookingCode: booking.bookingCode,
          facilityId: 'REDACTED_FOREIGN_FACILITY',
          redacted: true
        }
      };
    }

    if (booking.status === 'cancelled') {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'BOOKING_CANCELLED',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    if (booking.status === 'expired') {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'HOLD_EXPIRED',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    if (booking.status === 'pending_payment') {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'PENDING_PAYMENT',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    if (booking.status === 'no_show') {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'NO_SHOW_RECORDED',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    if (booking.status === 'completed') {
      return {
        valid: false,
        verdict: 'completed',
        code: 'ALREADY_COMPLETED',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    if (booking.status === 'checked_in') {
      return {
        valid: true,
        verdict: 'ready_checkout',
        code: 'OK_CHECKOUT',
        canCheckIn: false,
        canCheckOut: true,
        overstayMinutes: getOverstayMinutes(booking, nowIso),
        simulated: true,
        booking: booking
      };
    }

    // Status === 'confirmed': verify physical compatibility & admission window
    const vHeight = booking.vehicle && Number(booking.vehicle.heightM);
    const maxHeight = Number(facility.maxHeightM);
    const acceptedTypes = Array.isArray(facility.acceptedVehicleTypes) ? facility.acceptedVehicleTypes : ['motorcycle', 'car', 'suv', 'van'];
    if ((vHeight && maxHeight && vHeight > maxHeight) || (booking.vehicle && acceptedTypes.indexOf(booking.vehicle.type) === -1)) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'VEHICLE_INCOMPATIBLE',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    const minsUntilStart = diffMinutes(nowIso, booking.startsAt);
    const minsAfterEnd = diffMinutes(booking.endsAt, nowIso);
    if ((minsUntilStart !== null && minsUntilStart > EARLY_ADMISSION_MINUTES * 4) || (minsAfterEnd !== null && minsAfterEnd > 0)) {
      return {
        valid: false,
        verdict: 'rejected',
        code: 'OUTSIDE_ADMISSION_WINDOW',
        canCheckIn: false,
        canCheckOut: false,
        simulated: true,
        booking: booking
      };
    }

    return {
      valid: true,
      verdict: 'allow_checkin',
      code: 'OK_CHECKIN',
      canCheckIn: true,
      canCheckOut: false,
      graceElapsed: isGracePeriodElapsed(booking, nowIso),
      simulated: true,
      booking: booking
    };
  }

  /**
   * Computes operational KPIs strictly obeying A08 & AC-OP-05:
   * - Never mixes booked vs actual or estimated vs collected.
   * - Always returns null (rendered as N/A) when denominator is 0.
   * - Tags all figures as synthetic/simulated.
   */
  function computeOperationalKpis(bookings, incidents, facility, nowIso) {
    const safeBookings = Array.isArray(bookings) ? bookings : [];
    const safeIncidents = Array.isArray(incidents) ? incidents : [];
    const capacity = facility && Number(facility.totalCapacity) > 0 ? Number(facility.totalCapacity) : 0;

    const confirmedOrAttended = safeBookings.filter((b) =>
      b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed' || b.status === 'no_show'
    );
    const attended = safeBookings.filter((b) => b.status === 'checked_in' || b.status === 'completed');
    const completed = safeBookings.filter((b) => b.status === 'completed' && b.checkedInAt && b.checkedOutAt);
    const checkedInNow = safeBookings.filter((b) => b.status === 'checked_in');
    const noShows = safeBookings.filter((b) => b.status === 'no_show');
    const cancelledOrExpired = safeBookings.filter((b) => b.status === 'cancelled' || b.status === 'expired');

    const capacityIncidents = safeIncidents.filter((inc) => inc.type === 'no_physical_space');
    const openIncidents = safeIncidents.filter((inc) => inc.status !== 'resolved');
    const openCapacityIncidents = capacityIncidents.filter((inc) => inc.status !== 'resolved');

    // Arrival attempts = attended + denied due to no_physical_space
    const confirmedArrivalsDenominator = attended.length + capacityIncidents.length;
    const inventoryMismatchPct = confirmedArrivalsDenominator > 0
      ? Number(((capacityIncidents.length / confirmedArrivalsDenominator) * 100).toFixed(1))
      : null;

    // Attendance / fulfillment rate
    const fulfillmentDenominator = confirmedOrAttended.length;
    const fulfillmentPct = fulfillmentDenominator > 0
      ? Number(((attended.length / fulfillmentDenominator) * 100).toFixed(1))
      : null;

    // No-show rate
    const noShowDenominator = confirmedOrAttended.length;
    const noShowPct = noShowDenominator > 0
      ? Number(((noShows.length / noShowDenominator) * 100).toFixed(1))
      : null;

    // Booked vs Actual bay-hours
    const bookedBayHours = safeBookings
      .filter((b) => b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed')
      .reduce((acc, b) => {
        const mins = diffMinutes(b.startsAt, b.endsAt);
        return acc + (mins && mins > 0 ? mins / 60 : 0);
      }, 0);

    const actualBayHours = attended.reduce((acc, b) => {
      if (!b.checkedInAt) return acc;
      const endRef = b.checkedOutAt || nowIso;
      const mins = diffMinutes(b.checkedInAt, endRef);
      return acc + (mins && mins > 0 ? mins / 60 : 0);
    }, 0);

    const sellableBayHours = capacity * OPERATING_WINDOW_HOURS;
    const bookedUtilizationPct = sellableBayHours > 0
      ? Number(((bookedBayHours / sellableBayHours) * 100).toFixed(1))
      : null;
    const actualUtilizationPct = sellableBayHours > 0
      ? Number(((actualBayHours / sellableBayHours) * 100).toFixed(1))
      : null;

    // Planned vs Actual average duration (minutes) — strictly separated (AC-OP-03)
    const plannedDurationBookings = safeBookings.filter((b) =>
      b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed'
    );
    const avgPlannedMinutes = plannedDurationBookings.length > 0
      ? Math.round(
          plannedDurationBookings.reduce((acc, b) => acc + Math.max(0, diffMinutes(b.startsAt, b.endsAt) || 0), 0) /
          plannedDurationBookings.length
        )
      : null;

    const avgActualMinutes = completed.length > 0
      ? Math.round(
          completed.reduce((acc, b) => acc + Math.max(0, b.actualDurationMinutes != null ? b.actualDurationMinutes : (diffMinutes(b.checkedInAt, b.checkedOutAt) || 0)), 0) /
          completed.length
        )
      : null;

    // Median incident resolution time (minutes) — N/A if 0 resolved
    const resolvedDurations = safeIncidents
      .filter((inc) => inc.status === 'resolved' && inc.createdAt && inc.resolvedAt)
      .map((inc) => diffMinutes(inc.createdAt, inc.resolvedAt))
      .filter((m) => m !== null && m >= 0)
      .sort((a, b) => a - b);

    let medianIncidentResolutionMinutes = null;
    if (resolvedDurations.length > 0) {
      const mid = Math.floor(resolvedDurations.length / 2);
      medianIncidentResolutionMinutes = resolvedDurations.length % 2 === 0
        ? Math.round((resolvedDurations[mid - 1] + resolvedDurations[mid]) / 2)
        : resolvedDurations[mid];
    }

    // Financial traceability (V3-M02 / AC-OP-05): Estimated vs Pending vs Simulated Demo vs External (N/A)
    const activeRevenueBookings = safeBookings.filter((b) =>
      b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed'
    );
    const bookedEstimatedArs = activeRevenueBookings.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

    const payAtGaragePendingArs = activeRevenueBookings
      .filter((b) => b.paymentMethod === 'pay_at_garage' && b.paymentStatus === 'pending')
      .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

    const payAtGarageSimulatedSettledArs = activeRevenueBookings
      .filter((b) => b.paymentMethod === 'pay_at_garage' && b.paymentStatus === 'operator_recorded_simulated')
      .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

    const demoSimulatedApprovedArs = activeRevenueBookings
      .filter((b) => b.paymentMethod === 'demo_simulated' && b.paymentStatus === 'approved_demo')
      .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

    const overstayCount = checkedInNow.filter((b) => getOverstayMinutes(b, nowIso) > 0).length;

    return {
      provenance: 'synthetic_simulated_local',
      windowLabel: 'Daily shift (12h · America/Argentina/Buenos_Aires)',
      counts: {
        totalBookings: safeBookings.length,
        expectedArrivals: safeBookings.filter((b) => b.status === 'confirmed').length,
        checkedInNow: checkedInNow.length,
        completed: completed.length,
        noShows: noShows.length,
        cancelledOrExpired: cancelledOrExpired.length,
        overstayNow: overstayCount,
        openIncidents: openIncidents.length,
        openCapacityIncidents: openCapacityIncidents.length,
        totalIncidents: safeIncidents.length,
        resolvedIncidents: resolvedDurations.length
      },
      rates: {
        fulfillmentPct: fulfillmentPct,
        fulfillmentNumerator: attended.length,
        fulfillmentDenominator: fulfillmentDenominator,
        inventoryMismatchPct: inventoryMismatchPct,
        mismatchNumerator: capacityIncidents.length,
        mismatchDenominator: confirmedArrivalsDenominator,
        bookedUtilizationPct: bookedUtilizationPct,
        bookedBayHours: Number(bookedBayHours.toFixed(2)),
        actualUtilizationPct: actualUtilizationPct,
        actualBayHours: Number(actualBayHours.toFixed(2)),
        sellableBayHours: sellableBayHours,
        noShowPct: noShowPct,
        noShowNumerator: noShows.length,
        noShowDenominator: noShowDenominator
      },
      durations: {
        avgPlannedMinutes: avgPlannedMinutes,
        avgActualMinutes: avgActualMinutes,
        completedSampleCount: completed.length,
        medianIncidentResolutionMinutes: medianIncidentResolutionMinutes,
        resolvedIncidentCount: resolvedDurations.length
      },
      financials: {
        currency: 'ARS',
        bookedEstimatedArs: bookedEstimatedArs,
        payAtGaragePendingArs: payAtGaragePendingArs,
        payAtGarageSimulatedSettledArs: payAtGarageSimulatedSettledArs,
        demoSimulatedApprovedArs: demoSimulatedApprovedArs,
        externalCollectedArs: null, // Mercado Pago deferred (PF-D30); never fake collected revenue
        externalCollectedAvailable: false
      },
      salesPauseRecommended: openCapacityIncidents.length > 0
    };
  }

  function buildSyntheticCsvReport(facility, bookings, incidents, kpis) {
    const escapeCell = (val) => {
      const str = String(val == null ? '' : val);
      if (/[",\n]/.test(str)) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };
    const lines = [
      '# PARKFINDER_SPRINT_3B_OPERATOR_REPORT',
      `# PROVENANCE,SYNTHETIC_SIMULATED_LOCAL_NOT_REAL_COMMERCIAL_DATA`,
      `# FACILITY,${escapeCell(facility ? facility.name : 'Unknown')}`,
      `# WINDOW,${escapeCell(kpis.windowLabel)}`,
      '',
      'section,code_or_id,status,planned_start_art,planned_end_art,actual_check_in_art,actual_check_out_art,planned_min,actual_min,payment_method,payment_status,estimated_ars,notes'
    ];

    (bookings || []).forEach((b) => {
      const plannedMin = diffMinutes(b.startsAt, b.endsAt);
      const actualMin = b.actualDurationMinutes != null ? b.actualDurationMinutes : (b.checkedInAt && b.checkedOutAt ? diffMinutes(b.checkedInAt, b.checkedOutAt) : '');
      lines.push([
        'booking',
        b.bookingCode,
        b.status,
        b.startsAt,
        b.endsAt,
        b.checkedInAt || '',
        b.checkedOutAt || '',
        plannedMin != null ? plannedMin : '',
        actualMin,
        b.paymentMethod,
        b.paymentStatus,
        b.totalAmount,
        `bay=${b.bayLabel || ''};plate=${b.vehicle ? b.vehicle.plate : ''}`
      ].map(escapeCell).join(','));
    });

    (incidents || []).forEach((inc) => {
      lines.push([
        'incident',
        inc.id,
        inc.status,
        inc.createdAt,
        inc.resolvedAt || '',
        '',
        '',
        '',
        inc.resolvedAt ? (diffMinutes(inc.createdAt, inc.resolvedAt) || 0) : '',
        inc.type,
        inc.severity,
        '',
        `booking=${inc.bookingCode || 'none'};owner=${inc.owner};summary=${inc.summary}`
      ].map(escapeCell).join(','));
    });

    return lines.join('\n');
  }

  return {
    GRACE_PERIOD_MINUTES: GRACE_PERIOD_MINUTES,
    EARLY_ADMISSION_MINUTES: EARLY_ADMISSION_MINUTES,
    OPERATING_WINDOW_HOURS: OPERATING_WINDOW_HOURS,
    ALLOWED_STATUSES: ALLOWED_STATUSES,
    ALLOWED_TRANSITIONS: ALLOWED_TRANSITIONS,
    normalizeBookingCode: normalizeBookingCode,
    diffMinutes: diffMinutes,
    canTransition: canTransition,
    isOperatorAuthorizedForFacility: isOperatorAuthorizedForFacility,
    getOverstayMinutes: getOverstayMinutes,
    isGracePeriodElapsed: isGracePeriodElapsed,
    evaluateAdmission: evaluateAdmission,
    computeOperationalKpis: computeOperationalKpis,
    buildSyntheticCsvReport: buildSyntheticCsvReport
  };
}));
