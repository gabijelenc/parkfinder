/* =============================================================================
 * parkFinder — Sprint 3B · Operator Panel (Antigravity Independent Module)
 * operator-adapter.js — Async OperatorDataAdapter contract & Synthetic Adapter
 *
 * Design:
 *   All UI interactions pass exclusively through the async OperatorDataAdapter
 *   interface so Codex can later inject a SupabaseOperatorAdapter backed by
 *   Supabase Auth, RLS, and SECURITY DEFINER RPCs (pf_operator_*) without
 *   rewriting UI components or domain rules.
 *
 * IMPORTANT:
 *   SyntheticOperatorAdapter simulates role checks, facility scoping, state
 *   transitions, and idempotency locally in browser localStorage (isolated key)
 *   or memory fallback. No real data, no remote Supabase calls, no payments.
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const domain = require('./operator-domain.js');
    module.exports = factory(domain);
  } else {
    root.ParkFinderOperatorAdapter = factory(root.ParkFinderOperatorDomain);
  }
}(typeof self !== 'undefined' ? self : this, function (Domain) {
  'use strict';

  const STORAGE_KEY = 'parkfinder_v3_operator_antigravity_v1';
  const INITIAL_REFERENCE_NOW = '2026-11-30T10:15:00-03:00'; // Buenos Aires ART (UTC-3)

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createSeedState() {
    const facilities = {
      'fac-obelisco': {
        id: 'fac-obelisco',
        slug: 'garage-obelisco',
        canonicalGarageId: 'garage-obelisco',
        name: 'Garage Obelisco Centro',
        address: 'Av. Corrientes 1240, Microcentro, CABA',
        city: 'Buenos Aires',
        totalCapacity: 150,
        maxHeightM: 2.60,
        acceptedVehicleTypes: ['motorcycle', 'car', 'suv', 'van'],
        baseHourlyRateArs: 6000,
        isDemo: true
      },
      'fac-recoleta': {
        id: 'fac-recoleta',
        slug: 'garage-recoleta',
        canonicalGarageId: 'garage-recoleta',
        name: 'Garage Recoleta Centro',
        address: 'Av. Santa Fe 1500, Recoleta, CABA',
        city: 'Buenos Aires',
        totalCapacity: 90,
        maxHeightM: 1.95,
        acceptedVehicleTypes: ['motorcycle', 'car', 'suv'],
        baseHourlyRateArs: 6200,
        isDemo: true
      }
    };

    const actors = {
      'op-obelisco': {
        id: 'usr-op-obelisco-demo',
        email: 'op.obelisco@demo.parkfinder.ar',
        fullName: 'Martín Quiroga (Operador Demo)',
        role: 'operator',
        assignedFacilityIds: ['fac-obelisco'],
        activeFacilityId: 'fac-obelisco',
        simulatedAuth: true
      },
      'op-recoleta': {
        id: 'usr-op-recoleta-demo',
        email: 'op.recoleta@demo.parkfinder.ar',
        fullName: 'Sofía Benítez (Operadora Demo)',
        role: 'operator',
        assignedFacilityIds: ['fac-recoleta'],
        activeFacilityId: 'fac-recoleta',
        simulatedAuth: true
      },
      'driver-blocked': {
        id: 'usr-driver-qa-demo',
        email: 'driver.qa@demo.parkfinder.ar',
        fullName: 'Lucas Méndez (Conductor QA)',
        role: 'driver',
        assignedFacilityIds: [],
        activeFacilityId: null,
        simulatedAuth: true
      }
    };

    const bookings = [
      {
        id: 'bkg-001',
        bookingCode: 'PF-2026-8K4M2P',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P1-014',
        driverName: 'Carla Domínguez (Demo)',
        driverContact: 'driver.01@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AF412KP', makeModel: 'Toyota Corolla (Demo)', heightM: 1.45 },
        startsAt: '2026-11-30T10:00:00-03:00',
        endsAt: '2026-11-30T12:00:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'confirmed',
        totalAmount: 12000,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        isTest: true,
        events: [
          { id: 'ev-101', type: 'hold_created', at: '2026-11-30T09:12:00-03:00', actor: 'driver.01@demo.parkfinder.ar', note: 'Hold temporal de 10 min creado (sintético).', simulated: true },
          { id: 'ev-102', type: 'booking_confirmed', at: '2026-11-30T09:14:00-03:00', actor: 'driver.01@demo.parkfinder.ar', note: 'Confirmada con modalidad pago en cochera (pendiente).', simulated: true }
        ]
      },
      {
        id: 'bkg-002',
        bookingCode: 'PF-2026-4P7Y2C',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P1-022',
        driverName: 'Diego Ferreyra (Demo)',
        driverContact: 'driver.02@demo.parkfinder.ar',
        vehicle: { type: 'suv', plate: 'AG881TR', makeModel: 'VW Taos (Demo)', heightM: 1.78 },
        startsAt: '2026-11-30T10:30:00-03:00',
        endsAt: '2026-11-30T14:30:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'confirmed',
        totalAmount: 31200,
        currency: 'ARS',
        paymentMethod: 'demo_simulated',
        paymentStatus: 'approved_demo',
        isTest: true,
        events: [
          { id: 'ev-201', type: 'hold_created', at: '2026-11-30T08:40:00-03:00', actor: 'driver.02@demo.parkfinder.ar', note: 'Hold temporal creado (sintético).', simulated: true },
          { id: 'ev-202', type: 'booking_confirmed', at: '2026-11-30T08:42:00-03:00', actor: 'driver.02@demo.parkfinder.ar', note: 'Confirmada con pago simulado interno (sin cobro real).', simulated: true }
        ]
      },
      {
        id: 'bkg-003',
        bookingCode: 'PF-2026-6T9B1Z',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P2-008',
        driverName: 'Valeria Sosa (Demo)',
        driverContact: 'driver.03@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AE509MN', makeModel: 'Peugeot 208 (Demo)', heightM: 1.48 },
        startsAt: '2026-11-30T09:30:00-03:00',
        endsAt: '2026-11-30T11:30:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'confirmed',
        totalAmount: 12000,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        isTest: true,
        events: [
          { id: 'ev-301', type: 'booking_confirmed', at: '2026-11-30T08:05:00-03:00', actor: 'driver.03@demo.parkfinder.ar', note: 'Confirmada con pago en cochera. Superó ventana de gracia de 15 min.', simulated: true }
        ]
      },
      {
        id: 'bkg-004',
        bookingCode: 'PF-2026-3N9R5T',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P1-005',
        driverName: 'Matías Pereyra (Demo)',
        driverContact: 'driver.04@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AD219KL', makeModel: 'Honda Civic (Demo)', heightM: 1.46 },
        startsAt: '2026-11-30T08:30:00-03:00',
        endsAt: '2026-11-30T11:30:00-03:00',
        checkedInAt: '2026-11-30T08:34:00-03:00',
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'checked_in',
        totalAmount: 18000,
        currency: 'ARS',
        paymentMethod: 'demo_simulated',
        paymentStatus: 'approved_demo',
        isTest: true,
        events: [
          { id: 'ev-401', type: 'booking_confirmed', at: '2026-11-30T07:50:00-03:00', actor: 'driver.04@demo.parkfinder.ar', note: 'Reserva confirmada (pago simulado demo).', simulated: true },
          { id: 'ev-402', type: 'operator_checked_in', at: '2026-11-30T08:34:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Ingreso normal verificado en plaza P1-005.', simulated: true }
        ]
      },
      {
        id: 'bkg-005',
        bookingCode: 'PF-2026-7W2D4L',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P1-009',
        driverName: 'Luciana Paz (Demo)',
        driverContact: 'driver.05@demo.parkfinder.ar',
        vehicle: { type: 'suv', plate: 'AF903QW', makeModel: 'Ford Territory (Demo)', heightM: 1.80 },
        startsAt: '2026-11-30T07:30:00-03:00',
        endsAt: '2026-11-30T09:30:00-03:00',
        checkedInAt: '2026-11-30T07:35:00-03:00',
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'checked_in',
        totalAmount: 15600,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        isTest: true,
        events: [
          { id: 'ev-501', type: 'booking_confirmed', at: '2026-11-30T07:05:00-03:00', actor: 'driver.05@demo.parkfinder.ar', note: 'Confirmada con pago en cochera.', simulated: true },
          { id: 'ev-502', type: 'operator_checked_in', at: '2026-11-30T07:35:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Ingreso verificado en plaza P1-009.', simulated: true }
        ]
      },
      {
        id: 'bkg-006',
        bookingCode: 'PF-2026-1M5S8K',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'M1-003',
        driverName: 'Federico Ríos (Demo)',
        driverContact: 'driver.06@demo.parkfinder.ar',
        vehicle: { type: 'motorcycle', plate: 'A184JKL', makeModel: 'Honda CB300 (Demo)', heightM: 1.15 },
        startsAt: '2026-11-30T07:00:00-03:00',
        endsAt: '2026-11-30T09:00:00-03:00',
        checkedInAt: '2026-11-30T07:02:00-03:00',
        checkedOutAt: '2026-11-30T08:54:00-03:00',
        actualDurationMinutes: 112,
        status: 'completed',
        totalAmount: 7800,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'operator_recorded_simulated',
        isTest: true,
        events: [
          { id: 'ev-601', type: 'booking_confirmed', at: '2026-11-30T06:40:00-03:00', actor: 'driver.06@demo.parkfinder.ar', note: 'Confirmada con pago en cochera.', simulated: true },
          { id: 'ev-602', type: 'operator_checked_in', at: '2026-11-30T07:02:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Ingreso moto sector M1-003.', simulated: true },
          { id: 'ev-603', type: 'operator_checked_out', at: '2026-11-30T08:54:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Check-out normal. Duración efectiva: 112 min (planificado: 120 min). Pago en cochera registrado (simulado).', simulated: true }
        ]
      },
      {
        id: 'bkg-007',
        bookingCode: 'PF-2026-5C8V3M',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P2-011',
        driverName: 'Paula Romero (Demo)',
        driverContact: 'driver.07@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AC771PL', makeModel: 'Chevrolet Onix (Demo)', heightM: 1.47 },
        startsAt: '2026-11-30T11:00:00-03:00',
        endsAt: '2026-11-30T13:00:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'cancelled',
        totalAmount: 12000,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'cancelled',
        isTest: true,
        events: [
          { id: 'ev-701', type: 'booking_confirmed', at: '2026-11-30T07:20:00-03:00', actor: 'driver.07@demo.parkfinder.ar', note: 'Confirmada.', simulated: true },
          { id: 'ev-702', type: 'booking_cancelled', at: '2026-11-30T08:15:00-03:00', actor: 'driver.07@demo.parkfinder.ar', note: 'Cancelación anticipada (>2 h). Cupo liberado, cargo 0%.', simulated: true }
        ]
      },
      {
        id: 'bkg-008',
        bookingCode: 'PF-2026-2H6J9N',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'P2-019',
        driverName: 'Julián Acosta (Demo)',
        driverContact: 'driver.08@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AB340ZX', makeModel: 'Fiat Cronos (Demo)', heightM: 1.50 },
        startsAt: '2026-11-30T09:00:00-03:00',
        endsAt: '2026-11-30T11:00:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'expired',
        totalAmount: 12000,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'cancelled',
        isTest: true,
        events: [
          { id: 'ev-801', type: 'hold_created', at: '2026-11-30T08:10:00-03:00', actor: 'driver.08@demo.parkfinder.ar', note: 'Hold temporal de 10 min.', simulated: true },
          { id: 'ev-802', type: 'hold_expired', at: '2026-11-30T08:20:00-03:00', actor: 'system', note: 'Hold vencido sin confirmación; plaza liberada.', simulated: true }
        ]
      },
      {
        id: 'bkg-009',
        bookingCode: 'PF-2026-8D3F6W',
        facilityId: 'fac-obelisco',
        facilitySlug: 'garage-obelisco',
        bayLabel: 'PB-002',
        driverName: 'Esteban Navarro (Demo)',
        driverContact: 'driver.09@demo.parkfinder.ar',
        vehicle: { type: 'van', plate: 'AG204VH', makeModel: 'Renault Kangoo (Demo)', heightM: 2.15 },
        startsAt: '2026-11-30T11:30:00-03:00',
        endsAt: '2026-11-30T14:30:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'confirmed',
        totalAmount: 27900,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        isTest: true,
        events: [
          { id: 'ev-901', type: 'booking_confirmed', at: '2026-11-30T09:00:00-03:00', actor: 'driver.09@demo.parkfinder.ar', note: 'Confirmada con pago en cochera. Altura verificada (2,15 m ≤ 2,60 m).', simulated: true }
        ]
      },
      // Cross-garage bookings (Garage Recoleta Centro) — isolated from Obelisco operator!
      {
        id: 'bkg-101',
        bookingCode: 'PF-2026-9X1Q6B',
        facilityId: 'fac-recoleta',
        facilitySlug: 'garage-recoleta',
        bayLabel: 'R1-004',
        driverName: 'Camila Herrera (Demo)',
        driverContact: 'driver.10@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AF601RE', makeModel: 'Nissan Sentra (Demo)', heightM: 1.45 },
        startsAt: '2026-11-30T10:00:00-03:00',
        endsAt: '2026-11-30T12:00:00-03:00',
        checkedInAt: null,
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'confirmed',
        totalAmount: 12400,
        currency: 'ARS',
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        isTest: true,
        events: [
          { id: 'ev-1001', type: 'booking_confirmed', at: '2026-11-30T09:10:00-03:00', actor: 'driver.10@demo.parkfinder.ar', note: 'Confirmada para Garage Recoleta Centro.', simulated: true }
        ]
      },
      {
        id: 'bkg-102',
        bookingCode: 'PF-2026-9R4T2M',
        facilityId: 'fac-recoleta',
        facilitySlug: 'garage-recoleta',
        bayLabel: 'R1-007',
        driverName: 'Nicolás Vega (Demo)',
        driverContact: 'driver.11@demo.parkfinder.ar',
        vehicle: { type: 'car', plate: 'AE912RC', makeModel: 'VW Virtus (Demo)', heightM: 1.44 },
        startsAt: '2026-11-30T09:00:00-03:00',
        endsAt: '2026-11-30T11:00:00-03:00',
        checkedInAt: '2026-11-30T09:05:00-03:00',
        checkedOutAt: null,
        actualDurationMinutes: null,
        status: 'checked_in',
        totalAmount: 12400,
        currency: 'ARS',
        paymentMethod: 'demo_simulated',
        paymentStatus: 'approved_demo',
        isTest: true,
        events: [
          { id: 'ev-1101', type: 'operator_checked_in', at: '2026-11-30T09:05:00-03:00', actor: 'op.recoleta@demo.parkfinder.ar', note: 'Ingreso normal Recoleta.', simulated: true }
        ]
      }
    ];

    const incidents = [
      {
        id: 'INC-2026-001',
        facilityId: 'fac-obelisco',
        bookingId: null,
        bookingCode: null,
        type: 'arrival_out_of_conditions',
        severity: 'low',
        status: 'resolved',
        owner: 'Garage Manager',
        mitigation: 'bay_reassignment',
        summary: 'Vehículo de prueba arribó con portaequipaje superior; verificado despeje y reasignado a planta baja PB-004.',
        resolutionNote: 'Verificación de altura completada (2,35 m ≤ 2,60 m); ingreso asistido sin afectación de cupo.',
        createdAt: '2026-11-30T08:10:00-03:00',
        resolvedAt: '2026-11-30T08:38:00-03:00',
        createdBy: 'op.obelisco@demo.parkfinder.ar',
        simulated: true
      }
    ];

    return {
      version: 1,
      activeActorKey: 'op-obelisco',
      referenceNowIso: INITIAL_REFERENCE_NOW,
      facilities: facilities,
      actors: actors,
      bookings: bookings,
      incidents: incidents,
      idempotencyKeys: {},
      incidentSeq: 2
    };
  }

  function createSyntheticOperatorAdapter(options) {
    const opts = options || {};
    const storage = opts.storage !== undefined
      ? opts.storage
      : (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
    const storageKey = opts.storageKey || STORAGE_KEY;

    let memoryState = null;

    function loadState() {
      if (memoryState) return memoryState;
      if (storage) {
        try {
          const raw = storage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.version === 1 && parsed.facilities && parsed.bookings) {
              memoryState = parsed;
              return memoryState;
            }
          }
        } catch (_err) {
          // Graceful fallback to fresh in-memory seed
        }
      }
      memoryState = createSeedState();
      saveState(memoryState);
      return memoryState;
    }

    function saveState(state) {
      memoryState = state;
      if (storage) {
        try {
          storage.setItem(storageKey, JSON.stringify(state));
        } catch (_err) {
          // Ignore quota/private mode errors; in-memory state still works
        }
      }
    }

    function getActiveActor(state) {
      return state.actors[state.activeActorKey] || state.actors['op-obelisco'];
    }

    function getActiveFacility(state, actor) {
      if (!actor || !actor.activeFacilityId) return null;
      return state.facilities[actor.activeFacilityId] || null;
    }

    function ensureAuthorized(state, requestedFacilityId) {
      const actor = getActiveActor(state);
      const targetId = requestedFacilityId || actor.activeFacilityId;
      if (!targetId || !Domain.isOperatorAuthorizedForFacility(actor, targetId)) {
        return {
          ok: false,
          code: 'UNAUTHORIZED_ROLE',
          simulated: true,
          message: 'Actor is not authorized for this facility.'
        };
      }
      const facility = state.facilities[targetId];
      if (!facility) {
        return { ok: false, code: 'FACILITY_NOT_FOUND', simulated: true };
      }
      return { ok: true, actor: actor, facility: facility };
    }

    // -------------------------------------------------------------------------
    // Public Async OperatorDataAdapter Interface
    // -------------------------------------------------------------------------

    async function getOperatorContext() {
      const state = loadState();
      const actor = getActiveActor(state);
      const facility = getActiveFacility(state, actor);
      return {
        ok: true,
        adapterMode: 'synthetic_local',
        simulated: true,
        actor: deepClone(actor),
        facility: facility ? deepClone(facility) : null,
        referenceNowIso: state.referenceNowIso,
        availableActors: Object.keys(state.actors).map((key) => ({
          key: key,
          role: state.actors[key].role,
          fullName: state.actors[key].fullName,
          email: state.actors[key].email,
          facilityId: state.actors[key].activeFacilityId
        }))
      };
    }

    async function setSimulatedActor(actorKey) {
      const state = loadState();
      if (!state.actors[actorKey]) {
        return { ok: false, code: 'INVALID_ACTOR', simulated: true };
      }
      state.activeActorKey = actorKey;
      saveState(state);
      return getOperatorContext();
    }

    async function advanceSimulatedClock(minutes) {
      const state = loadState();
      const current = new Date(state.referenceNowIso).getTime();
      const nextMs = current + Number(minutes || 30) * 60000;
      const baMs = nextMs - 3 * 60 * 60 * 1000;
      const d = new Date(baMs);
      const pad = (n) => String(n).padStart(2, '0');
      state.referenceNowIso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00-03:00`;
      saveState(state);
      return { ok: true, referenceNowIso: state.referenceNowIso, simulated: true };
    }

    async function listGarageBookings(facilityId, filters) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const f = filters || {};
      const query = String(f.query || '').trim().toLowerCase();
      const openIncidentBookingIds = new Set(
        state.incidents
          .filter((inc) => inc.facilityId === auth.facility.id && inc.status !== 'resolved' && inc.bookingId)
          .map((inc) => inc.bookingId)
      );

      let items = state.bookings
        .filter((b) => b.facilityId === auth.facility.id)
        .map((b) => {
          const clone = deepClone(b);
          clone.overstayMinutes = Domain.getOverstayMinutes(clone, state.referenceNowIso);
          clone.graceElapsed = Domain.isGracePeriodElapsed(clone, state.referenceNowIso);
          clone.hasOpenIncident = openIncidentBookingIds.has(clone.id);
          return clone;
        });

      if (f.statusGroup && f.statusGroup !== 'all') {
        if (f.statusGroup === 'exceptions') {
          items = items.filter((b) =>
            b.status === 'cancelled' || b.status === 'expired' || b.status === 'no_show' || b.hasOpenIncident || b.overstayMinutes > 0
          );
        } else {
          items = items.filter((b) => b.status === f.statusGroup);
        }
      }

      if (f.paymentMethod && f.paymentMethod !== 'all') {
        items = items.filter((b) => b.paymentMethod === f.paymentMethod);
      }

      if (query) {
        items = items.filter((b) =>
          b.bookingCode.toLowerCase().includes(query) ||
          (b.vehicle && b.vehicle.plate.toLowerCase().includes(query)) ||
          (b.driverName && b.driverName.toLowerCase().includes(query)) ||
          (b.bayLabel && b.bayLabel.toLowerCase().includes(query))
        );
      }

      // Sort operationally: overstays & active checked_in first, then confirmed chronologically, then completed/exceptions
      const rank = (b) => {
        if (b.status === 'checked_in' && b.overstayMinutes > 0) return 0;
        if (b.status === 'checked_in') return 1;
        if (b.status === 'confirmed') return 2;
        if (b.status === 'pending_payment') return 3;
        if (b.status === 'completed') return 4;
        return 5;
      };
      items.sort((a, b) => rank(a) - rank(b) || a.startsAt.localeCompare(b.startsAt));

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        facility: deepClone(auth.facility),
        referenceNowIso: state.referenceNowIso,
        bookings: items
      };
    }

    async function validateBookingCode(facilityId, rawCode) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) {
        return {
          ok: false,
          valid: false,
          verdict: 'rejected',
          code: 'UNAUTHORIZED_ROLE',
          canCheckIn: false,
          canCheckOut: false,
          simulated: true,
          booking: null
        };
      }

      const normalized = Domain.normalizeBookingCode(rawCode);
      const found = normalized
        ? state.bookings.find((b) => Domain.normalizeBookingCode(b.bookingCode) === normalized)
        : null;

      const evaluation = Domain.evaluateAdmission({
        actor: auth.actor,
        facility: auth.facility,
        code: normalized,
        booking: found ? deepClone(found) : null,
        nowIso: state.referenceNowIso
      });

      return Object.assign({ ok: true, referenceNowIso: state.referenceNowIso }, evaluation);
    }

    async function performCheckIn(facilityId, bookingId, payload) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const idempKey = p.idempotencyKey ? `checkin:${bookingId}:${p.idempotencyKey}` : null;
      if (idempKey && state.idempotencyKeys[idempKey]) {
        return {
          ok: true,
          code: 'IDEMPOTENT_REPLAY',
          idempotentReplay: true,
          simulated: true,
          booking: deepClone(state.bookings.find((b) => b.id === bookingId))
        };
      }

      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND', simulated: true };
      if (booking.facilityId !== auth.facility.id) {
        return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      }

      // Idempotent guard if already checked in (AC-OP-02: duplicate check-in produces no second event)
      if (booking.status === 'checked_in') {
        return {
          ok: true,
          code: 'ALREADY_CHECKED_IN',
          idempotentReplay: true,
          simulated: true,
          booking: deepClone(booking)
        };
      }

      if (!Domain.canTransition(booking.status, 'checked_in')) {
        return {
          ok: false,
          code: 'INVALID_STATE_TRANSITION',
          fromStatus: booking.status,
          toStatus: 'checked_in',
          simulated: true
        };
      }

      if (p.physicalSpaceAvailable === false) {
        return {
          ok: false,
          code: 'NO_PHYSICAL_SPACE',
          simulated: true,
          message: 'Check-in blocked: physical space unavailable. Log an AC-OP-04 incident instead.'
        };
      }

      const actualInIso = p.checkedInAt || state.referenceNowIso;
      if (p.bayLabel && String(p.bayLabel).trim()) {
        booking.bayLabel = String(p.bayLabel).trim().toUpperCase();
      }
      booking.status = 'checked_in';
      booking.checkedInAt = actualInIso;
      booking.events.push({
        id: 'ev-ci-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        type: 'operator_checked_in',
        at: actualInIso,
        actor: auth.actor.email,
        note: (p.note && String(p.note).trim())
          ? String(p.note).trim()
          : `Check-in confirmado en plaza ${booking.bayLabel} (simulado).`,
        simulated: true
      });

      if (idempKey) state.idempotencyKeys[idempKey] = true;
      saveState(state);

      return {
        ok: true,
        code: 'CHECKED_IN',
        idempotentReplay: false,
        simulated: true,
        booking: deepClone(booking)
      };
    }

    async function performCheckOut(facilityId, bookingId, payload) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND', simulated: true };
      if (booking.facilityId !== auth.facility.id) {
        return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      }

      if (booking.status === 'completed') {
        return {
          ok: true,
          code: 'ALREADY_COMPLETED',
          idempotentReplay: true,
          simulated: true,
          booking: deepClone(booking)
        };
      }

      // AC-OP-03: cannot check-out without valid prior check-in
      if (!Domain.canTransition(booking.status, 'completed') || !booking.checkedInAt) {
        return {
          ok: false,
          code: 'CHECKIN_REQUIRED',
          fromStatus: booking.status,
          simulated: true
        };
      }

      // Cross-module safety guard: never check-out while EV cable is energized or wash is in progress
      if (p.activeEvSessionCharging === true) {
        return {
          ok: false,
          code: 'CHECKOUT_BLOCKED_ACTIVE_EV_CHARGING',
          simulated: true
        };
      }
      if (p.activeWashOrderInProgress === true) {
        return {
          ok: false,
          code: 'CHECKOUT_BLOCKED_ACTIVE_WASH_SERVICE',
          simulated: true
        };
      }

      const actualOutIso = p.checkedOutAt || state.referenceNowIso;
      const effectiveMins = Domain.diffMinutes(booking.checkedInAt, actualOutIso);
      if (effectiveMins === null || effectiveMins <= 0) {
        return {
          ok: false,
          code: 'INVALID_CHECKOUT_TIME',
          simulated: true
        };
      }

      const overstayMins = Math.max(0, Domain.diffMinutes(booking.endsAt, actualOutIso) || 0);
      booking.status = 'completed';
      booking.checkedOutAt = actualOutIso;
      booking.actualDurationMinutes = effectiveMins;

      if (booking.paymentMethod === 'pay_at_garage' && p.markGaragePaymentRecorded === true) {
        booking.paymentStatus = 'operator_recorded_simulated';
      }

      const overstaySuffix = overstayMins > 0
        ? ` Sobreestadía: ${overstayMins} min (${p.overstayHandling || 'review'}; sin extensión automática).`
        : '';

      booking.events.push({
        id: 'ev-co-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        type: 'operator_checked_out',
        at: actualOutIso,
        actor: auth.actor.email,
        note: `Check-out registrado (simulado). Duración efectiva: ${effectiveMins} min.${overstaySuffix}` +
          (p.note ? ` Nota: ${String(p.note).trim()}` : ''),
        simulated: true
      });

      saveState(state);

      return {
        ok: true,
        code: 'CHECKED_OUT',
        idempotentReplay: false,
        overstayMinutes: overstayMins,
        actualDurationMinutes: effectiveMins,
        simulated: true,
        booking: deepClone(booking)
      };
    }

    async function recordVerifiedNoShow(facilityId, bookingId, payload) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND', simulated: true };
      if (booking.facilityId !== auth.facility.id) {
        return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      }

      if (booking.status === 'no_show') {
        return { ok: true, code: 'ALREADY_NO_SHOW', idempotentReplay: true, simulated: true, booking: deepClone(booking) };
      }

      if (!Domain.canTransition(booking.status, 'no_show')) {
        return { ok: false, code: 'INVALID_STATE_TRANSITION', fromStatus: booking.status, toStatus: 'no_show', simulated: true };
      }

      if (!Domain.isGracePeriodElapsed(booking, state.referenceNowIso)) {
        return { ok: false, code: 'GRACE_PERIOD_NOT_ELAPSED', simulated: true };
      }

      booking.status = 'no_show';
      booking.events.push({
        id: 'ev-ns-' + Date.now(),
        type: 'operator_no_show_verified',
        at: state.referenceNowIso,
        actor: auth.actor.email,
        note: (p.note && String(p.note).trim())
          ? String(p.note).trim()
          : 'No-show verificado tras tolerancia de 15 min (simulado; sin cobros reales).',
        simulated: true
      });

      saveState(state);
      return { ok: true, code: 'NO_SHOW_RECORDED', simulated: true, booking: deepClone(booking) };
    }

    async function listIncidents(facilityId) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const items = state.incidents
        .filter((inc) => inc.facilityId === auth.facility.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        incidents: deepClone(items)
      };
    }

    async function createIncident(facilityId, payload) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const summary = String(p.summary || '').trim();
      if (!summary) {
        return { ok: false, code: 'SUMMARY_REQUIRED', simulated: true };
      }

      let linkedBooking = null;
      if (p.bookingCode) {
        const normalized = Domain.normalizeBookingCode(p.bookingCode);
        linkedBooking = state.bookings.find((b) =>
          b.facilityId === auth.facility.id && Domain.normalizeBookingCode(b.bookingCode) === normalized
        ) || null;
      }

      const incId = 'INC-2026-' + String(state.incidentSeq++).padStart(3, '0');
      const isCapacity = p.type === 'no_physical_space';
      const incident = {
        id: incId,
        facilityId: auth.facility.id,
        bookingId: linkedBooking ? linkedBooking.id : null,
        bookingCode: linkedBooking ? linkedBooking.bookingCode : (p.bookingCode ? Domain.normalizeBookingCode(p.bookingCode) : null),
        type: p.type || 'other_operational',
        severity: isCapacity ? 'high' : (p.severity || 'medium'),
        status: isCapacity ? 'escalated' : 'open',
        owner: p.owner || (isCapacity ? 'Platform Ops / Support' : 'Garage Manager'),
        mitigation: p.mitigation || (isCapacity ? 'pause_sales' : 'support_escalation'),
        summary: summary,
        resolutionNote: null,
        pauseSalesRecommended: isCapacity,
        createdAt: state.referenceNowIso,
        resolvedAt: null,
        createdBy: auth.actor.email,
        simulated: true
      };

      state.incidents.unshift(incident);

      if (linkedBooking) {
        linkedBooking.events.push({
          id: 'ev-inc-' + Date.now(),
          type: 'incident_logged',
          at: state.referenceNowIso,
          actor: auth.actor.email,
          note: `Incidencia ${incId} (${incident.type}): ${summary}`,
          simulated: true
        });
      }

      saveState(state);
      return { ok: true, code: 'INCIDENT_CREATED', simulated: true, incident: deepClone(incident) };
    }

    async function updateIncidentStatus(facilityId, incidentId, payload) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const inc = state.incidents.find((item) => item.id === incidentId && item.facilityId === auth.facility.id);
      if (!inc) return { ok: false, code: 'INCIDENT_NOT_FOUND', simulated: true };

      const p = payload || {};
      const nextStatus = p.status;
      if (['open', 'escalated', 'resolved'].indexOf(nextStatus) === -1) {
        return { ok: false, code: 'INVALID_INCIDENT_STATUS', simulated: true };
      }

      inc.status = nextStatus;
      if (nextStatus === 'resolved') {
        const createdMs = new Date(inc.createdAt).getTime();
        const refMs = new Date(state.referenceNowIso).getTime();
        // Ensure non-negative elapsed time (if resolved in same synthetic minute, record +12 min simulated elapsed or referenceNow)
        const resolvedIso = refMs > createdMs
          ? state.referenceNowIso
          : new Date(createdMs + 12 * 60000).toISOString();
        inc.resolvedAt = p.resolvedAt || resolvedIso;
        inc.resolutionNote = String(p.resolutionNote || 'Resolución operativa registrada (simulada).').trim();
        inc.pauseSalesRecommended = false;
      }

      saveState(state);
      return { ok: true, code: 'INCIDENT_UPDATED', simulated: true, incident: deepClone(inc) };
    }

    async function getOperationalKpis(facilityId) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const facilityBookings = state.bookings.filter((b) => b.facilityId === auth.facility.id);
      const facilityIncidents = state.incidents.filter((i) => i.facilityId === auth.facility.id);
      const kpis = Domain.computeOperationalKpis(facilityBookings, facilityIncidents, auth.facility, state.referenceNowIso);

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        facility: deepClone(auth.facility),
        referenceNowIso: state.referenceNowIso,
        kpis: kpis
      };
    }

    async function getBookingTimeline(facilityId, bookingId) {
      const state = loadState();
      const auth = ensureAuthorized(state, facilityId);
      if (!auth.ok) return auth;

      const booking = state.bookings.find((b) => b.id === bookingId && b.facilityId === auth.facility.id);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND', simulated: true };

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        booking: deepClone(booking),
        events: deepClone(booking.events || [])
      };
    }

    async function resetDemoData() {
      const fresh = createSeedState();
      saveState(fresh);
      return getOperatorContext();
    }

    return {
      adapterName: 'SyntheticOperatorAdapter',
      isSimulated: true,
      getOperatorContext: getOperatorContext,
      setSimulatedActor: setSimulatedActor,
      advanceSimulatedClock: advanceSimulatedClock,
      listGarageBookings: listGarageBookings,
      validateBookingCode: validateBookingCode,
      performCheckIn: performCheckIn,
      performCheckOut: performCheckOut,
      recordVerifiedNoShow: recordVerifiedNoShow,
      listIncidents: listIncidents,
      createIncident: createIncident,
      updateIncidentStatus: updateIncidentStatus,
      getOperationalKpis: getOperationalKpis,
      getBookingTimeline: getBookingTimeline,
      resetDemoData: resetDemoData
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    INITIAL_REFERENCE_NOW: INITIAL_REFERENCE_NOW,
    createSeedState: createSeedState,
    createSyntheticOperatorAdapter: createSyntheticOperatorAdapter
  };
}));
