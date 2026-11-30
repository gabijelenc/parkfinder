/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity Independent Module · PF-D29)
 * addons-adapter.js — Async AddonsDataAdapter contract & Synthetic Adapter
 *
 * Swappable integration boundary for Codex:
 *   Inject window.ParkFinderCustomAddonsAdapter (backed by Supabase RLS and
 *   SECURITY DEFINER RPCs pf_addons_*) to replace SyntheticAddonsAdapter
 *   without changing UI components or domain rules.
 *
 * IMPORTANT:
 *   All slot locks, quotes, consent records, role checks, and cancellations
 *   here are SIMULATED locally in isolated localStorage
 *   ('parkfinder_v3_addons_antigravity_v1'). No real payments, no remote DB.
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const catalog = require('./addons-catalog.js');
    const domain = require('./addons-domain.js');
    const evDomain = require('./addons-ev-domain.js');
    module.exports = factory(catalog, domain, evDomain);
  } else {
    root.ParkFinderAddonsAdapter = factory(
      root.ParkFinderAddonsCatalog,
      root.ParkFinderAddonsDomain,
      root.ParkFinderEvDomain
    );
  }
}(typeof self !== 'undefined' ? self : this, function (Catalog, Domain, EvDomain) {
  'use strict';

  const STORAGE_KEY = 'parkfinder_v3_addons_antigravity_v1';
  const REF_NOW_ISO = '2026-11-30T10:15:00-03:00';

  function deepClone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  function createSeedState() {
    const facilities = {
      'fac-obelisco': {
        id: 'fac-obelisco',
        slug: 'garage-obelisco',
        canonicalGarageId: 'garage-obelisco',
        name: 'Garage Obelisco Centro',
        address: 'Av. Corrientes 1240, Microcentro, CABA',
        baseHourlyRateArs: 6000,
        totalParkingSpaces: 150
      },
      'fac-recoleta': {
        id: 'fac-recoleta',
        slug: 'garage-recoleta',
        canonicalGarageId: 'garage-recoleta',
        name: 'Garage Recoleta Centro',
        address: 'Av. Santa Fe 1500, Recoleta, CABA',
        baseHourlyRateArs: 6200,
        totalParkingSpaces: 90
      },
      'fac-chacarita': {
        id: 'fac-chacarita',
        slug: 'garage-chacarita',
        canonicalGarageId: 'garage-chacarita',
        name: 'Garage Chacarita',
        address: 'Av. Corrientes 6150, Chacarita, CABA',
        baseHourlyRateArs: 3500,
        totalParkingSpaces: 55
      }
    };

    // Per-garage configurable offerings (separate service resource pools)
    const facilityOfferings = {
      'fac-obelisco': [
        { serviceCode: 'exterior_wash', enabled: true, priceArs: 8500, durationMin: 35, bufferMin: 10, totalSlots: 3, usedSlots: 1 },
        { serviceCode: 'interior_vacuum', enabled: true, priceArs: 7000, durationMin: 30, bufferMin: 10, totalSlots: 2, usedSlots: 0 },
        { serviceCode: 'full_wash', enabled: true, priceArs: 13500, durationMin: 70, bufferMin: 15, totalSlots: 2, usedSlots: 1 }
      ],
      'fac-recoleta': [
        { serviceCode: 'exterior_wash', enabled: true, priceArs: 9200, durationMin: 40, bufferMin: 10, totalSlots: 2, usedSlots: 0 },
        { serviceCode: 'interior_vacuum', enabled: true, priceArs: 7800, durationMin: 30, bufferMin: 10, totalSlots: 2, usedSlots: 1 },
        { serviceCode: 'full_wash', enabled: false, priceArs: 14800, durationMin: 75, bufferMin: 15, totalSlots: 0, usedSlots: 0 }
      ],
      'fac-chacarita': [
        { serviceCode: 'exterior_wash', enabled: false, priceArs: 7500, durationMin: 35, bufferMin: 10, totalSlots: 0, usedSlots: 0 },
        { serviceCode: 'interior_vacuum', enabled: false, priceArs: 6500, durationMin: 30, bufferMin: 10, totalSlots: 0, usedSlots: 0 },
        { serviceCode: 'full_wash', enabled: false, priceArs: 12000, durationMin: 70, bufferMin: 15, totalSlots: 0, usedSlots: 0 }
      ]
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

    // Synthetic baseline bookings & service orders for pilot metrics & operator view
    const bookings = [
      {
        id: 'bk-seed-1',
        bookingCode: 'PF-2026-ADD101',
        facilityId: 'fac-obelisco',
        vehicleType: 'car',
        plate: 'AF412KP',
        driverName: 'Carla Domínguez (Demo)',
        stayDurationMinutes: 120,
        parkingSubtotalArs: 12000,
        addonsSubtotalArs: 13500,
        grandTotalArs: 25500,
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        bookingStatus: 'confirmed',
        quoteId: 'Q-ADD-1-garage-obelisco',
        createdAt: '2026-11-30T08:40:00-03:00',
        simulated: true
      },
      {
        id: 'bk-seed-2',
        bookingCode: 'PF-2026-ADD102',
        facilityId: 'fac-obelisco',
        vehicleType: 'suv',
        plate: 'AG881TR',
        driverName: 'Diego Ferreyra (Demo)',
        stayDurationMinutes: 180,
        parkingSubtotalArs: 23400,
        addonsSubtotalArs: 10625,
        grandTotalArs: 34025,
        paymentMethod: 'demo_simulated',
        paymentStatus: 'approved_demo',
        bookingStatus: 'confirmed',
        quoteId: 'Q-ADD-2-garage-obelisco',
        createdAt: '2026-11-30T09:05:00-03:00',
        simulated: true
      },
      {
        id: 'bk-seed-3',
        bookingCode: 'PF-2026-ADD103',
        facilityId: 'fac-obelisco',
        vehicleType: 'car',
        plate: 'AD219KL',
        driverName: 'Matías Pereyra (Demo)',
        stayDurationMinutes: 120,
        parkingSubtotalArs: 12000,
        addonsSubtotalArs: 0,
        grandTotalArs: 12000,
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        bookingStatus: 'confirmed',
        quoteId: 'Q-ADD-3-garage-obelisco',
        createdAt: '2026-11-30T09:20:00-03:00',
        simulated: true
      },
      {
        id: 'bk-seed-4',
        bookingCode: 'PF-2026-ADD201',
        facilityId: 'fac-recoleta',
        vehicleType: 'car',
        plate: 'AF601RE',
        driverName: 'Camila Herrera (Demo)',
        stayDurationMinutes: 120,
        parkingSubtotalArs: 12400,
        addonsSubtotalArs: 7800,
        grandTotalArs: 20200,
        paymentMethod: 'pay_at_garage',
        paymentStatus: 'pending',
        bookingStatus: 'confirmed',
        quoteId: 'Q-ADD-4-garage-recoleta',
        createdAt: '2026-11-30T09:10:00-03:00',
        simulated: true
      }
    ];

    const serviceOrders = [
      {
        id: 'so-001',
        orderCode: 'SRV-2026-001',
        bookingId: 'bk-seed-1',
        bookingCode: 'PF-2026-ADD101',
        facilityId: 'fac-obelisco',
        serviceCode: 'full_wash',
        vehicleType: 'car',
        plate: 'AF412KP',
        driverName: 'Carla Domínguez (Demo)',
        durationMin: 70,
        priceArs: 13500,
        status: 'assigned',
        wasDelayed: false,
        consentGranted: true,
        consentTimestamp: '2026-11-30T08:40:00-03:00',
        assignedTo: 'Operador lavado #1 (Demo)',
        createdAt: '2026-11-30T08:40:00-03:00',
        events: [
          { type: 'service_requested', at: '2026-11-30T08:40:00-03:00', actor: 'driver.01@demo.parkfinder.ar', note: 'Lavado completo solicitado con consentimiento explícito.' },
          { type: 'service_assigned', at: '2026-11-30T08:52:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Asignado a dársena de lavado #1.' }
        ],
        simulated: true
      },
      {
        id: 'so-002',
        orderCode: 'SRV-2026-002',
        bookingId: 'bk-seed-2',
        bookingCode: 'PF-2026-ADD102',
        facilityId: 'fac-obelisco',
        serviceCode: 'exterior_wash',
        vehicleType: 'suv',
        plate: 'AG881TR',
        driverName: 'Diego Ferreyra (Demo)',
        durationMin: 35,
        priceArs: 10625,
        status: 'completed',
        wasDelayed: false,
        consentGranted: true,
        consentTimestamp: '2026-11-30T09:05:00-03:00',
        assignedTo: 'Operador lavado #2 (Demo)',
        createdAt: '2026-11-30T09:05:00-03:00',
        completedAt: '2026-11-30T09:45:00-03:00',
        events: [
          { type: 'service_requested', at: '2026-11-30T09:05:00-03:00', actor: 'driver.02@demo.parkfinder.ar', note: 'Lavado exterior solicitado con consentimiento.' },
          { type: 'service_completed', at: '2026-11-30T09:45:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Completado a tiempo en dársena #2.' }
        ],
        simulated: true
      },
      // Order without consent (synthetic QA edge case for AC-ADD-04 blocking test!)
      {
        id: 'so-003',
        orderCode: 'SRV-2026-003',
        bookingId: 'bk-seed-2',
        bookingCode: 'PF-2026-ADD102',
        facilityId: 'fac-obelisco',
        serviceCode: 'interior_vacuum',
        vehicleType: 'suv',
        plate: 'AG881TR',
        driverName: 'Diego Ferreyra (Demo)',
        durationMin: 30,
        priceArs: 8750,
        status: 'assigned',
        wasDelayed: false,
        consentGranted: false,
        consentTimestamp: null,
        assignedTo: 'Pendiente verificación',
        createdAt: '2026-11-30T09:50:00-03:00',
        events: [
          { type: 'service_requested', at: '2026-11-30T09:50:00-03:00', actor: 'qa-fixture', note: 'Caso QA sin consentimiento registrado: el inicio debe bloquearse (AC-ADD-04).' }
        ],
        simulated: true
      },
      {
        id: 'so-004',
        orderCode: 'SRV-2026-004',
        bookingId: 'bk-seed-4',
        bookingCode: 'PF-2026-ADD201',
        facilityId: 'fac-recoleta',
        serviceCode: 'interior_vacuum',
        vehicleType: 'car',
        plate: 'AF601RE',
        driverName: 'Camila Herrera (Demo)',
        durationMin: 30,
        priceArs: 7800,
        status: 'in_progress',
        wasDelayed: false,
        consentGranted: true,
        consentTimestamp: '2026-11-30T09:10:00-03:00',
        assignedTo: 'Operador Recoleta #1 (Demo)',
        createdAt: '2026-11-30T09:10:00-03:00',
        events: [
          { type: 'service_in_progress', at: '2026-11-30T09:30:00-03:00', actor: 'op.recoleta@demo.parkfinder.ar', note: 'Aspirado iniciado en Recoleta.' }
        ],
        simulated: true
      }
    ];

    // Identifiable EV Chargers linked to physical compatible bays (PF-D29 / V31-C02 Pilot)
    const chargers = [
      {
        id: 'CHG-OB-01',
        facilityId: 'fac-obelisco',
        linkedBayLabel: 'EV-P1-01',
        connectorType: 'type2',
        currentType: 'AC',
        nominalKw: 7.4,
        pricePerKwhArs: 420,
        sessionFeeArs: 800,
        maxHeightM: 2.60,
        supportedVehicleTypes: ['car', 'suv', 'van'],
        operationalStatus: 'available',
        outOfServiceReason: null
      },
      {
        id: 'CHG-OB-02',
        facilityId: 'fac-obelisco',
        linkedBayLabel: 'EV-P1-02',
        connectorType: 'type2',
        currentType: 'AC',
        nominalKw: 22,
        pricePerKwhArs: 490,
        sessionFeeArs: 800,
        maxHeightM: 2.60,
        supportedVehicleTypes: ['car', 'suv', 'van'],
        operationalStatus: 'available',
        outOfServiceReason: null
      },
      {
        id: 'CHG-OB-03',
        facilityId: 'fac-obelisco',
        linkedBayLabel: 'EV-P1-03',
        connectorType: 'ccs2',
        currentType: 'DC',
        nominalKw: 50,
        pricePerKwhArs: 680,
        sessionFeeArs: 1200,
        maxHeightM: 2.60,
        supportedVehicleTypes: ['car', 'suv', 'van'],
        operationalStatus: 'available',
        outOfServiceReason: null
      },
      {
        id: 'CHG-OB-04',
        facilityId: 'fac-obelisco',
        linkedBayLabel: 'EV-P1-04',
        connectorType: 'type2',
        currentType: 'AC',
        nominalKw: 11,
        pricePerKwhArs: 450,
        sessionFeeArs: 800,
        maxHeightM: 2.60,
        supportedVehicleTypes: ['car', 'suv', 'van'],
        operationalStatus: 'out_of_service',
        outOfServiceReason: 'Mantenimiento preventivo de tablero (sintético).'
      },
      {
        id: 'CHG-RC-01',
        facilityId: 'fac-recoleta',
        linkedBayLabel: 'EV-R1-01',
        connectorType: 'type2',
        currentType: 'AC',
        nominalKw: 11,
        pricePerKwhArs: 460,
        sessionFeeArs: 800,
        maxHeightM: 1.95,
        supportedVehicleTypes: ['car', 'suv'],
        operationalStatus: 'available',
        outOfServiceReason: null
      },
      {
        id: 'CHG-RC-02',
        facilityId: 'fac-recoleta',
        linkedBayLabel: 'EV-R1-02',
        connectorType: 'type2',
        currentType: 'AC',
        nominalKw: 7.4,
        pricePerKwhArs: 430,
        sessionFeeArs: 800,
        maxHeightM: 1.95,
        supportedVehicleTypes: ['car', 'suv'],
        operationalStatus: 'available',
        outOfServiceReason: null
      }
    ];

    const evSessions = [
      {
        id: 'evs-001',
        sessionCode: 'EVS-2026-001',
        bookingId: 'bk-seed-1',
        bookingCode: 'PF-2026-ADD101',
        facilityId: 'fac-obelisco',
        chargerId: 'CHG-OB-02',
        linkedBayLabel: 'EV-P1-02',
        connectorType: 'type2',
        nominalKw: 22,
        vehicleProfileKey: 'ev_compact',
        plate: 'AE740EV',
        driverName: 'Carla Domínguez (Demo)',
        startsAt: '2026-11-30T10:00:00-03:00',
        endsAt: '2026-11-30T12:00:00-03:00',
        status: 'reserved',
        estimatedKwh: 19.0,
        estimatedChargeMinutes: 115,
        deliveredKwh: null,
        deliveredMinutes: null,
        lockedPricePerKwhArs: 490,
        lockedSessionFeeArs: 800,
        lockedEstimatedCostArs: 10110,
        quoteId: 'Q-ADD-1-garage-obelisco',
        consentGranted: true,
        interruptionReason: null,
        events: [
          { type: 'ev_reserved', at: '2026-11-30T08:40:00-03:00', actor: 'driver.01@demo.parkfinder.ar', note: 'Cargador CHG-OB-02 (plaza EV-P1-02) reservado para 10:00–12:00 ART.' }
        ],
        simulated: true
      },
      {
        id: 'evs-002',
        sessionCode: 'EVS-2026-002',
        bookingId: 'bk-seed-2',
        bookingCode: 'PF-2026-ADD102',
        facilityId: 'fac-obelisco',
        chargerId: 'CHG-OB-03',
        linkedBayLabel: 'EV-P1-03',
        connectorType: 'ccs2',
        nominalKw: 50,
        vehicleProfileKey: 'ev_suv_ccs2',
        plate: 'AG510EV',
        driverName: 'Diego Ferreyra (Demo)',
        startsAt: '2026-11-30T09:15:00-03:00',
        endsAt: '2026-11-30T11:15:00-03:00',
        status: 'charging',
        startedAt: '2026-11-30T09:20:00-03:00',
        estimatedKwh: 42.4,
        estimatedChargeMinutes: 57,
        deliveredKwh: 28.5,
        deliveredMinutes: 38,
        lockedPricePerKwhArs: 680,
        lockedSessionFeeArs: 1200,
        lockedEstimatedCostArs: 30032,
        quoteId: 'Q-ADD-2-garage-obelisco',
        consentGranted: true,
        interruptionReason: null,
        events: [
          { type: 'ev_reserved', at: '2026-11-30T08:50:00-03:00', actor: 'driver.02@demo.parkfinder.ar', note: 'Cargador rápido CCS2 CHG-OB-03 reservado.' },
          { type: 'ev_charging_started', at: '2026-11-30T09:20:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Inicio de carga simulada en plaza EV-P1-03.' }
        ],
        simulated: true
      },
      {
        id: 'evs-003',
        sessionCode: 'EVS-2026-003',
        bookingId: 'bk-seed-3',
        bookingCode: 'PF-2026-ADD103',
        facilityId: 'fac-obelisco',
        chargerId: 'CHG-OB-01',
        linkedBayLabel: 'EV-P1-01',
        connectorType: 'type2',
        nominalKw: 7.4,
        vehicleProfileKey: 'phev_suv',
        plate: 'AF820PH',
        driverName: 'Matías Pereyra (Demo)',
        startsAt: '2026-11-30T07:00:00-03:00',
        endsAt: '2026-11-30T09:00:00-03:00',
        status: 'completed',
        startedAt: '2026-11-30T07:05:00-03:00',
        completedAt: '2026-11-30T08:48:00-03:00',
        estimatedKwh: 11.2,
        estimatedChargeMinutes: 101,
        deliveredKwh: 11.2,
        deliveredMinutes: 103,
        lockedPricePerKwhArs: 420,
        lockedSessionFeeArs: 800,
        lockedEstimatedCostArs: 5504,
        quoteId: 'Q-ADD-3-garage-obelisco',
        consentGranted: true,
        interruptionReason: null,
        events: [
          { type: 'ev_charging_completed', at: '2026-11-30T08:48:00-03:00', actor: 'op.obelisco@demo.parkfinder.ar', note: 'Carga simulada completada (11,2 kWh est.).' }
        ],
        simulated: true
      },
      {
        id: 'evs-004',
        sessionCode: 'EVS-2026-004',
        bookingId: 'bk-seed-4',
        bookingCode: 'PF-2026-ADD201',
        facilityId: 'fac-recoleta',
        chargerId: 'CHG-RC-02',
        linkedBayLabel: 'EV-R1-02',
        connectorType: 'type2',
        nominalKw: 7.4,
        vehicleProfileKey: 'ev_compact',
        plate: 'AF601RE',
        driverName: 'Camila Herrera (Demo)',
        startsAt: '2026-11-30T10:00:00-03:00',
        endsAt: '2026-11-30T12:00:00-03:00',
        status: 'reserved',
        estimatedKwh: 12.8,
        estimatedChargeMinutes: 115,
        deliveredKwh: null,
        deliveredMinutes: null,
        lockedPricePerKwhArs: 430,
        lockedSessionFeeArs: 800,
        lockedEstimatedCostArs: 6304,
        quoteId: 'Q-ADD-4-garage-recoleta',
        consentGranted: true,
        interruptionReason: null,
        events: [
          { type: 'ev_reserved', at: '2026-11-30T09:10:00-03:00', actor: 'driver.10@demo.parkfinder.ar', note: 'Cargador Recoleta CHG-RC-02 reservado.' }
        ],
        simulated: true
      }
    ];

    return {
      version: 2,
      activeActorKey: 'op-obelisco',
      referenceNowIso: REF_NOW_ISO,
      facilities: facilities,
      facilityOfferings: facilityOfferings,
      chargers: chargers,
      evSessions: evSessions,
      evIncidents: [],
      actors: actors,
      bookings: bookings,
      serviceOrders: serviceOrders,
      serviceIncidents: [],
      idempotencyKeys: {},
      quoteSeq: 10,
      orderSeq: 5,
      bookingSeq: 104,
      incidentSeq: 1,
      evSessionSeq: 5,
      evIncidentSeq: 1
    };
  }

  function createSyntheticAddonsAdapter(options) {
    const opts = options || {};
    const storage = opts.storage !== undefined
      ? opts.storage
      : (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
    const storageKey = opts.storageKey || STORAGE_KEY;
    // EV Pilot is explicitly DISABLED by default outside explicit demo activation
    let evPilotEnabled = Boolean(opts.evPilotEnabled === true);

    let mem = null;

    function load() {
      if (mem) return mem;
      if (storage) {
        try {
          const raw = storage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.version === 2 && parsed.facilities && parsed.facilityOfferings && parsed.chargers) {
              mem = parsed;
              return mem;
            }
          }
        } catch (_err) {
          // fallback to seed
        }
      }
      mem = createSeedState();
      save(mem);
      return mem;
    }

    function save(state) {
      mem = state;
      if (storage) {
        try {
          storage.setItem(storageKey, JSON.stringify(state));
        } catch (_err) {
          // ignore storage errors
        }
      }
    }

    function activeActor(state) {
      return state.actors[state.activeActorKey] || state.actors['op-obelisco'];
    }

    function ensureOperator(state, requestedFacilityId) {
      const actor = activeActor(state);
      const targetId = requestedFacilityId || actor.activeFacilityId;
      if (!targetId || !Domain.isOperatorAuthorized(actor, targetId)) {
        return { ok: false, code: 'UNAUTHORIZED_ROLE', simulated: true };
      }
      const facility = state.facilities[targetId];
      if (!facility) return { ok: false, code: 'FACILITY_NOT_FOUND', simulated: true };
      return { ok: true, actor: actor, facility: facility };
    }

    // -------------------------------------------------------------------------
    // Public Async AddonsDataAdapter Interface (Cleaning Add-ons + EV Pilot)
    // -------------------------------------------------------------------------

    async function isEvPilotEnabled() {
      return evPilotEnabled;
    }

    async function setEvPilotEnabled(enabled) {
      evPilotEnabled = Boolean(enabled);
      return { ok: true, evPilotEnabled: evPilotEnabled, simulated: true };
    }

    async function getContext() {
      const state = load();
      const actor = activeActor(state);
      const facility = actor.activeFacilityId ? state.facilities[actor.activeFacilityId] : null;
      const facilitiesWithEvMeta = Object.values(state.facilities).map((f) => {
        const clone = deepClone(f);
        const facChargers = state.chargers.filter((c) => c.facilityId === f.id);
        clone.chargerCount = facChargers.length;
        clone.operationalChargerCount = facChargers.filter((c) => c.operationalStatus !== 'out_of_service').length;
        clone.hasEvChargers = facChargers.length > 0;
        return clone;
      });
      return {
        ok: true,
        adapterMode: 'synthetic_local',
        simulated: true,
        evPilotEnabled: evPilotEnabled,
        referenceNowIso: state.referenceNowIso,
        actor: deepClone(actor),
        operatorFacility: facility ? deepClone(facility) : null,
        facilities: facilitiesWithEvMeta,
        availableActors: Object.keys(state.actors).map((k) => ({
          key: k,
          role: state.actors[k].role,
          fullName: state.actors[k].fullName,
          email: state.actors[k].email,
          facilityId: state.actors[k].activeFacilityId
        }))
      };
    }

    async function setSimulatedActor(actorKey) {
      const state = load();
      if (!state.actors[actorKey]) return { ok: false, code: 'INVALID_ACTOR' };
      state.activeActorKey = actorKey;
      save(state);
      return getContext();
    }

    async function listFacilityCatalog(facilityId, vehicleType, stayDurationMinutes) {
      const state = load();
      const facility = state.facilities[facilityId];
      if (!facility) return { ok: false, code: 'FACILITY_NOT_FOUND' };
      const offerings = state.facilityOfferings[facilityId] || [];

      const activeCatalog = offerings
        .filter((o) => o.enabled)
        .map((o) => {
          const bp = Catalog.getBlueprint(o.serviceCode);
          const elig = Domain.evaluateOfferingEligibility({
            offering: o,
            blueprint: bp,
            vehicleType: vehicleType,
            stayDurationMinutes: stayDurationMinutes
          });
          return Object.assign({}, deepClone(o), {
            blueprint: deepClone(bp),
            eligibility: elig
          });
        });

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        facility: deepClone(facility),
        rawOfferings: deepClone(offerings),
        activeCatalog: activeCatalog,
        plannedV31: Catalog.listPlannedV31Blueprints().map(deepClone)
      };
    }

    async function listFacilityChargers(facilityId, params) {
      const state = load();
      const facility = state.facilities[facilityId];
      if (!facility) return { ok: false, code: 'FACILITY_NOT_FOUND', simulated: true };
      const p = params || {};
      const startsAtIso = p.startsAtIso || '2026-11-30T10:00:00-03:00';
      const stayDurationMinutes = Number(p.stayDurationMinutes || 120);
      const endsAtIso = EvDomain.addMinutesIsoBA(startsAtIso, stayDurationMinutes);
      const vehicleProfile = p.vehicleProfile || Catalog.getVehicleProfile(p.vehicleProfileKey) || null;

      const list = state.chargers
        .filter((c) => c.facilityId === facilityId)
        .map((c) => {
          const elig = EvDomain.evaluateChargerEligibility({
            charger: c,
            vehicleProfile: vehicleProfile,
            startsAtIso: startsAtIso,
            endsAtIso: endsAtIso,
            stayDurationMinutes: stayDurationMinutes,
            evSessions: state.evSessions,
            evPilotEnabled: evPilotEnabled
          });
          return Object.assign({}, deepClone(c), {
            liveStatus: EvDomain.deriveChargerLiveStatus(c, state.evSessions, state.referenceNowIso),
            eligibility: elig
          });
        });

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        evPilotEnabled: evPilotEnabled,
        facility: deepClone(facility),
        startsAtIso: startsAtIso,
        endsAtIso: endsAtIso,
        chargers: list
      };
    }

    function computeEffectiveEvWindowMinutes(offerings, cleaningCodes, stayDurationMinutes) {
      const safeCodes = Array.isArray(cleaningCodes) ? cleaningCodes.filter((c) => c !== 'ev_charging') : [];
      if (safeCodes.length === 0) return Number(stayDurationMinutes || 0);
      const cleaningReservedMin = safeCodes.reduce((sum, code) => {
        const off = (offerings || []).find((o) => o.serviceCode === code);
        return sum + (off ? Number(off.durationMin || 0) + Number(off.bufferMin || 0) : 0);
      }, 0);
      return Number(stayDurationMinutes || 0) - cleaningReservedMin - EvDomain.WASH_EV_HANDOVER_BUFFER_MIN;
    }

    async function quoteBookingWithAddons(params) {
      const state = load();
      const facility = state.facilities[params.facilityId];
      if (!facility) return { ok: false, code: 'FACILITY_NOT_FOUND' };
      const offerings = state.facilityOfferings[params.facilityId] || [];
      const selectedCodes = Array.isArray(params.selectedCodes) ? params.selectedCodes : [];
      const cleaningCodes = selectedCodes.filter((c) => c !== 'ev_charging');

      let evEstimate = null;
      let evError = null;
      let sequentialTooShort = false;
      if (params.chargerId) {
        const charger = state.chargers.find((c) => c.id === params.chargerId && c.facilityId === params.facilityId);
        const vehicleProfile = params.vehicleProfile || Catalog.getVehicleProfile(params.vehicleProfileKey) || null;
        const startsAtIso = params.startsAtIso || '2026-11-30T10:00:00-03:00';
        const endsAtIso = EvDomain.addMinutesIsoBA(startsAtIso, params.stayDurationMinutes);
        const effectiveEvMinutes = computeEffectiveEvWindowMinutes(offerings, cleaningCodes, params.stayDurationMinutes);
        if (cleaningCodes.length > 0 && effectiveEvMinutes < EvDomain.MIN_EV_STAY_MINUTES) {
          evError = 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV';
          sequentialTooShort = true;
        } else {
          const elig = EvDomain.evaluateChargerEligibility({
            charger: charger,
            vehicleProfile: vehicleProfile,
            startsAtIso: startsAtIso,
            endsAtIso: endsAtIso,
            stayDurationMinutes: effectiveEvMinutes,
            evSessions: state.evSessions,
            evPilotEnabled: evPilotEnabled
          });
          if (elig.eligible) {
            evEstimate = elig.estimate;
          } else {
            evError = elig.reasonCode;
          }
        }
      }

      const version = state.quoteSeq++;
      const quote = Domain.calculateVersionedQuote({
        facility: facility,
        offerings: offerings,
        vehicleType: params.vehicleType,
        stayDurationMinutes: params.stayDurationMinutes,
        selectedCodes: cleaningCodes,
        evEstimate: evEstimate,
        quoteVersion: version
      });
      if (sequentialTooShort) {
        quote.sequentialSafety = {
          sequentialRequired: true,
          safe: false,
          code: 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV',
          requiredSequentialMinutes: (Number(params.stayDurationMinutes || 0) - computeEffectiveEvWindowMinutes(offerings, cleaningCodes, params.stayDurationMinutes)) + EvDomain.MIN_EV_STAY_MINUTES,
          stayDurationMinutes: Number(params.stayDurationMinutes || 0),
          protocol: 'sequential_no_simultaneous_wash_ev'
        };
      }
      save(state);
      return { ok: true, code: 'QUOTED', simulated: true, evError: evError, quote: quote };
    }

    /**
     * QA helper simulating concurrent depletion of a service resource pool
     * (AC-ADD-03) while keeping the parking bay available.
     */
    async function simulateServiceSlotDepletion(facilityId, serviceCode) {
      const state = load();
      const offerings = state.facilityOfferings[facilityId] || [];
      const off = offerings.find((o) => o.serviceCode === serviceCode);
      if (!off) return { ok: false, code: 'SERVICE_NOT_FOUND' };
      off.usedSlots = off.totalSlots;
      save(state);
      return { ok: true, code: 'SLOTS_DEPLETED_SIM', simulated: true, offering: deepClone(off) };
    }

    async function confirmBookingWithAddons(payload) {
      const state = load();
      const p = payload || {};
      const idempKey = p.idempotencyKey ? `confirm:${p.idempotencyKey}` : null;
      if (idempKey && state.idempotencyKeys[idempKey]) {
        const existing = state.bookings.find((b) => b.id === state.idempotencyKeys[idempKey]);
        return { ok: true, code: 'IDEMPOTENT_REPLAY', idempotentReplay: true, simulated: true, booking: deepClone(existing) };
      }

      const facility = state.facilities[p.facilityId];
      if (!facility) return { ok: false, code: 'FACILITY_NOT_FOUND', simulated: true };

      const selectedCodes = Array.isArray(p.selectedCodes) ? p.selectedCodes : [];

      // AC-ADD-02: reject duplicate atomic components defensively
      if (Domain.hasDuplicateComponents(selectedCodes)) {
        return { ok: false, code: 'DUPLICATE_COMPONENT', simulated: true };
      }

      // Reject any unimplemented V3.1 service (including ev_charging when EV pilot flag is OFF)
      for (const code of selectedCodes) {
        const bp = Catalog.getBlueprint(code);
        if (!bp || !Catalog.isBlueprintActive(bp, { evPilotEnabled: evPilotEnabled })) {
          return { ok: false, code: 'NOT_IMPLEMENTED_V31', serviceCode: code, simulated: true };
        }
      }

      // Separate EV charger validation & interval double-booking guard
      const cleaningCodes = selectedCodes.filter((c) => c !== 'ev_charging');
      const offerings = state.facilityOfferings[p.facilityId] || [];
      let evEstimate = null;
      let chosenCharger = null;
      const startsAtIso = p.startsAtIso || '2026-11-30T10:00:00-03:00';
      const endsAtIso = EvDomain.addMinutesIsoBA(startsAtIso, p.stayDurationMinutes);
      const vehicleProfile = p.vehicleProfile || Catalog.getVehicleProfile(p.vehicleProfileKey) || null;

      if (p.chargerId || selectedCodes.indexOf('ev_charging') !== -1) {
        if (!evPilotEnabled) {
          return { ok: false, code: 'EV_PILOT_DISABLED', simulated: true };
        }
        const effectiveEvMinutes = computeEffectiveEvWindowMinutes(offerings, cleaningCodes, p.stayDurationMinutes);
        if (cleaningCodes.length > 0 && effectiveEvMinutes < EvDomain.MIN_EV_STAY_MINUTES) {
          return {
            ok: false,
            code: 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV',
            stayDurationMinutes: Number(p.stayDurationMinutes || 0),
            effectiveEvMinutes: effectiveEvMinutes,
            minEvStayMinutes: EvDomain.MIN_EV_STAY_MINUTES,
            simulated: true
          };
        }
        chosenCharger = state.chargers.find((c) => c.id === p.chargerId && c.facilityId === p.facilityId);
        const evElig = EvDomain.evaluateChargerEligibility({
          charger: chosenCharger,
          vehicleProfile: vehicleProfile,
          startsAtIso: startsAtIso,
          endsAtIso: endsAtIso,
          stayDurationMinutes: effectiveEvMinutes,
          evSessions: state.evSessions,
          evPilotEnabled: evPilotEnabled
        });
        if (!evElig.eligible) {
          return {
            ok: false,
            code: evElig.reasonCode,
            conflictingBookingCode: evElig.conflictingBookingCode || null,
            parkingOnlyQuote: Domain.calculateVersionedQuote({
              facility: facility,
              offerings: offerings,
              vehicleType: p.vehicleType,
              stayDurationMinutes: p.stayDurationMinutes,
              selectedCodes: cleaningCodes,
              evEstimate: null,
              quoteVersion: state.quoteSeq++
            }),
            simulated: true
          };
        }
        evEstimate = evElig.estimate;
      }

      const freshQuote = Domain.calculateVersionedQuote({
        facility: facility,
        offerings: offerings,
        vehicleType: p.vehicleType,
        stayDurationMinutes: p.stayDurationMinutes,
        selectedCodes: cleaningCodes,
        evEstimate: evEstimate,
        quoteVersion: state.quoteSeq++
      });

      // AC-ADD-03: verify every requested cleaning add-on still has slot capacity & compatibility
      if (freshQuote.droppedReasons.length > 0) {
        const slotLoss = freshQuote.droppedReasons.find((r) => r.reasonCode === 'NO_SERVICE_SLOT');
        return {
          ok: false,
          code: slotLoss ? 'SERVICE_SLOT_UNAVAILABLE' : 'REVALIDATION_REQUIRED',
          droppedReasons: freshQuote.droppedReasons,
          parkingOnlyQuote: Domain.calculateVersionedQuote({
            facility: facility,
            offerings: offerings,
            vehicleType: p.vehicleType,
            stayDurationMinutes: p.stayDurationMinutes,
            selectedCodes: [],
            evEstimate: null,
            quoteVersion: state.quoteSeq++
          }),
          simulated: true
        };
      }

      // AC-ADD-04: explicit vehicle consent mandatory when any service requires access/movement
      if (freshQuote.requiresExplicitConsent && p.consentGranted !== true) {
        return { ok: false, code: 'CONSENT_REQUIRED', simulated: true };
      }

      // Cross-module electrical & physical safety check: wash/movement and EV charging cannot overlap
      if (freshQuote.sequentialSafety && freshQuote.sequentialSafety.sequentialRequired && !freshQuote.sequentialSafety.safe) {
        return {
          ok: false,
          code: 'SEQUENTIAL_STAY_TOO_SHORT_FOR_WASH_AND_EV',
          sequentialSafety: freshQuote.sequentialSafety,
          simulated: true
        };
      }

      // Allocate separate cleaning service resource slots atomically (simulated)
      freshQuote.selectedItems.forEach((item) => {
        const off = offerings.find((o) => o.serviceCode === item.serviceCode);
        if (off) off.usedSlots = Math.min(off.totalSlots, (off.usedSlots || 0) + 1);
      });

      const seq = state.bookingSeq++;
      const bookingId = 'bk-ses-' + seq;
      const bookingCode = 'PF-2026-ADD' + seq;
      const payMethod = p.paymentMethod === 'demo_simulated' ? 'demo_simulated' : 'pay_at_garage';
      const booking = {
        id: bookingId,
        bookingCode: bookingCode,
        facilityId: facility.id,
        canonicalGarageId: facility.canonicalGarageId || facility.slug,
        vehicleType: p.vehicleType,
        vehicleProfileKey: vehicleProfile ? vehicleProfile.key : null,
        plate: p.plate || (vehicleProfile ? vehicleProfile.plate : 'AF999QA'),
        driverName: p.driverName || 'Conductor Demo (Sesión)',
        linkedBayLabel: chosenCharger ? chosenCharger.linkedBayLabel : null,
        executionProtocol: freshQuote.sequentialSafety ? freshQuote.sequentialSafety.protocol : 'single_service_or_parking_only',
        startsAt: startsAtIso,
        endsAt: endsAtIso,
        stayDurationMinutes: p.stayDurationMinutes,
        parkingSubtotalArs: freshQuote.parkingSubtotalArs,
        cleaningAddonsSubtotalArs: freshQuote.cleaningAddonsSubtotalArs,
        evChargingSubtotalArs: freshQuote.evChargingSubtotalArs,
        addonsSubtotalArs: freshQuote.addonsSubtotalArs,
        grandTotalArs: freshQuote.grandTotalArs,
        paymentMethod: payMethod,
        paymentStatus: payMethod === 'demo_simulated' ? 'approved_demo' : 'pending',
        bookingStatus: 'confirmed',
        quoteId: freshQuote.quoteId,
        createdAt: state.referenceNowIso,
        simulated: true
      };
      state.bookings.unshift(booking);

      const createdOrders = [];
      freshQuote.selectedItems.forEach((item) => {
        const oSeq = state.orderSeq++;
        const order = {
          id: 'so-' + String(oSeq).padStart(3, '0'),
          orderCode: 'SRV-2026-' + String(oSeq).padStart(3, '0'),
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          facilityId: facility.id,
          serviceCode: item.serviceCode,
          vehicleType: booking.vehicleType,
          plate: booking.plate,
          driverName: booking.driverName,
          durationMin: item.durationMin,
          priceArs: item.priceArs,
          status: 'requested',
          wasDelayed: false,
          consentGranted: true,
          consentTimestamp: state.referenceNowIso,
          assignedTo: null,
          createdAt: state.referenceNowIso,
          events: [
            {
              type: 'service_requested',
              at: state.referenceNowIso,
              actor: 'driver.session@demo.parkfinder.ar',
              note: `Servicio ${item.serviceCode} reservado (cotización ${freshQuote.quoteId}) con consentimiento explícito.`
            }
          ],
          simulated: true
        };
        state.serviceOrders.unshift(order);
        createdOrders.push(order);
      });

      let createdEvSession = null;
      if (chosenCharger && evEstimate) {
        const evSeq = state.evSessionSeq++;
        createdEvSession = {
          id: 'evs-' + String(evSeq).padStart(3, '0'),
          sessionCode: 'EVS-2026-' + String(evSeq).padStart(3, '0'),
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          facilityId: facility.id,
          chargerId: chosenCharger.id,
          linkedBayLabel: chosenCharger.linkedBayLabel,
          connectorType: chosenCharger.connectorType,
          nominalKw: chosenCharger.nominalKw,
          vehicleProfileKey: vehicleProfile ? vehicleProfile.key : null,
          plate: booking.plate,
          driverName: booking.driverName,
          startsAt: startsAtIso,
          endsAt: endsAtIso,
          status: 'reserved',
          estimatedKwh: evEstimate.estimatedKwh,
          estimatedChargeMinutes: evEstimate.estimatedChargeMinutes,
          deliveredKwh: null,
          deliveredMinutes: null,
          lockedPricePerKwhArs: chosenCharger.pricePerKwhArs,
          lockedSessionFeeArs: chosenCharger.sessionFeeArs,
          lockedEstimatedCostArs: evEstimate.estimatedCostArs,
          quoteId: freshQuote.quoteId,
          consentGranted: true,
          interruptionReason: null,
          events: [
            {
              type: 'ev_reserved',
              at: state.referenceNowIso,
              actor: 'driver.session@demo.parkfinder.ar',
              note: `Cargador ${chosenCharger.id} (plaza ${chosenCharger.linkedBayLabel}) reservado simultáneamente con cotización ${freshQuote.quoteId}.`
            }
          ],
          simulated: true
        };
        state.evSessions.unshift(createdEvSession);
      }

      if (idempKey) state.idempotencyKeys[idempKey] = booking.id;
      save(state);

      return {
        ok: true,
        code: 'CONFIRMED',
        idempotentReplay: false,
        simulated: true,
        booking: deepClone(booking),
        serviceOrders: deepClone(createdOrders),
        evSession: createdEvSession ? deepClone(createdEvSession) : null
      };
    }

    async function listSessionBookings() {
      const state = load();
      return {
        ok: true,
        bookings: state.bookings.map((b) => {
          const clone = deepClone(b);
          clone.orders = state.serviceOrders.filter((o) => o.bookingId === b.id).map(deepClone);
          clone.evSessions = state.evSessions.filter((s) => s.bookingId === b.id).map(deepClone);
          return clone;
        })
      };
    }

    /**
     * AC-ADD-05: Independent cancellation of a cleaning service order releases
     * its slot and preserves the confirmed parking reservation (and any EV session).
     */
    async function cancelServiceOrder(orderId) {
      const state = load();
      const order = state.serviceOrders.find((o) => o.id === orderId);
      if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', simulated: true };
      if (order.status === 'cancelled') {
        return { ok: true, code: 'IDEMPOTENT_REPLAY', idempotentReplay: true, simulated: true, order: deepClone(order) };
      }
      if (order.status === 'completed') {
        return { ok: false, code: 'CANNOT_CANCEL_COMPLETED', simulated: true };
      }

      order.status = 'cancelled';
      order.events.push({
        type: 'service_cancelled',
        at: state.referenceNowIso,
        actor: 'driver.session@demo.parkfinder.ar',
        note: 'Cancelación independiente de servicio (simulada). Cupo de servicio liberado; estacionamiento intacto.'
      });

      const off = (state.facilityOfferings[order.facilityId] || []).find((x) => x.serviceCode === order.serviceCode);
      if (off && off.usedSlots > 0) off.usedSlots--;

      recomputeBookingAddonsTotals(state, order.bookingId);
      save(state);
      return { ok: true, code: 'SERVICE_CANCELLED', idempotentReplay: false, simulated: true, order: deepClone(order) };
    }

    /**
     * Partial EV cancellation: releases the identifiable charger for that interval
     * while preserving the confirmed parking booking (and any cleaning add-on).
     */
    async function cancelEvSessionOnly(evSessionId) {
      const state = load();
      const session = state.evSessions.find((s) => s.id === evSessionId);
      if (!session) return { ok: false, code: 'EV_SESSION_NOT_FOUND', simulated: true };
      if (session.status === 'cancelled') {
        return { ok: true, code: 'IDEMPOTENT_REPLAY', idempotentReplay: true, simulated: true, evSession: deepClone(session) };
      }
      if (session.status === 'completed' || session.status === 'charging') {
        return { ok: false, code: 'CANNOT_CANCEL_ACTIVE_OR_COMPLETED_EV', simulated: true };
      }

      session.status = 'cancelled';
      session.events.push({
        type: 'ev_cancelled_partial',
        at: state.referenceNowIso,
        actor: 'driver.session@demo.parkfinder.ar',
        note: `Cancelación parcial de carga EV (${session.chargerId}). Cargador liberado; estacionamiento preservado.`
      });

      recomputeBookingAddonsTotals(state, session.bookingId);
      save(state);
      return { ok: true, code: 'EV_SESSION_CANCELLED', idempotentReplay: false, simulated: true, evSession: deepClone(session) };
    }

    function recomputeBookingAddonsTotals(state, bookingId) {
      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking || booking.bookingStatus === 'cancelled') return;
      const cleaningArs = state.serviceOrders
        .filter((o) => o.bookingId === booking.id && o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.priceArs || 0), 0);
      const evArs = state.evSessions
        .filter((s) => s.bookingId === booking.id && s.status !== 'cancelled')
        .reduce((sum, s) => sum + Number(s.lockedEstimatedCostArs || 0), 0);
      booking.cleaningAddonsSubtotalArs = cleaningArs;
      booking.evChargingSubtotalArs = evArs;
      booking.addonsSubtotalArs = cleaningArs + evArs;
      booking.grandTotalArs = booking.parkingSubtotalArs + booking.addonsSubtotalArs;
    }

    /**
     * AC-ADD-05 + Cross-Module QA Safety:
     * Cancels full booking + linked reserved cleaning orders + linked reserved EV sessions.
     * - NEVER silently cancels a booking while an EV session is actively `charging`
     *   (unless `options.safeInterruptActiveEv === true`, which safely interrupts charging,
     *    calculates prorated energy settlement vs refund, and opens a physical-unplug incident).
     * - NEVER silently cancels while a cleaning/wash service order is `in_progress`.
     */
    async function cancelFullBooking(bookingId, options) {
      const state = load();
      const opts = options || {};
      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND', simulated: true };
      if (booking.bookingStatus === 'cancelled') {
        return { ok: true, code: 'IDEMPOTENT_REPLAY', idempotentReplay: true, simulated: true, booking: deepClone(booking) };
      }

      const activeChargingSession = state.evSessions.find(
        (s) => s.bookingId === booking.id && s.status === 'charging'
      );
      if (activeChargingSession && opts.safeInterruptActiveEv !== true) {
        return {
          ok: false,
          code: 'ACTIVE_EV_SESSION_IN_PROGRESS',
          activeEvSessionId: activeChargingSession.id,
          chargerId: activeChargingSession.chargerId,
          requiresSafeInterruption: true,
          simulated: true
        };
      }

      const activeWashOrder = state.serviceOrders.find(
        (o) => o.bookingId === booking.id && o.status === 'in_progress'
      );
      if (activeWashOrder && opts.forceAbortActiveService !== true) {
        return {
          ok: false,
          code: 'ACTIVE_WASH_SERVICE_IN_PROGRESS',
          activeOrderId: activeWashOrder.id,
          serviceCode: activeWashOrder.serviceCode,
          simulated: true
        };
      }

      let cancellationSettlement = {
        evProratedConsumedArs: 0,
        evRefundableArs: 0,
        unplugVerificationRequired: false,
        evIncidentId: null
      };

      if (activeChargingSession && opts.safeInterruptActiveEv === true) {
        const settle = EvDomain.evaluateActiveEvCancellationSettlement({
          session: activeChargingSession,
          deliveredKwh: opts.deliveredKwh,
          deliveredMinutes: opts.deliveredMinutes
        });
        const reason = String(opts.reason || 'Cancelación de reserva con sesión EV en curso — interrupción segura requerida.').trim();
        activeChargingSession.status = 'interrupted';
        activeChargingSession.completedAt = state.referenceNowIso;
        activeChargingSession.interruptionReason = reason;
        activeChargingSession.deliveredKwh = settle.deliveredKwh;
        activeChargingSession.deliveredMinutes = settle.deliveredMinutes;
        activeChargingSession.proratedConsumedArs = settle.proratedEvChargeArs;
        activeChargingSession.refundableEvArs = settle.refundableEvArs;
        activeChargingSession.unplugVerificationRequired = true;
        activeChargingSession.events.push({
          type: 'ev_interrupted_by_booking_cancellation',
          at: state.referenceNowIso,
          actor: opts.actor || 'operator_safe_interrupt@demo.parkfinder.ar',
          note: `Sesión EV interrumpida por cancelación de reserva (${settle.deliveredKwh} kWh consumidos / ARS ${settle.proratedEvChargeArs} prorrateado; ARS ${settle.refundableEvArs} reembolsable). Requiere verificación física de desconexión.`
        });

        const evInc = {
          id: 'EVINC-2026-' + String(state.evIncidentSeq++).padStart(3, '0'),
          facilityId: activeChargingSession.facilityId,
          chargerId: activeChargingSession.chargerId,
          evSessionId: activeChargingSession.id,
          sessionCode: activeChargingSession.sessionCode,
          type: 'cancelled_during_active_charge',
          summary: `Reserva ${booking.bookingCode} cancelada con carga activa. Verificar desconexión física en ${activeChargingSession.chargerId} antes de liberar cargador.`,
          createdAt: state.referenceNowIso,
          createdBy: opts.actor || 'system_ev_safety',
          simulated: true
        };
        state.evIncidents.unshift(evInc);

        cancellationSettlement = {
          evProratedConsumedArs: settle.proratedEvChargeArs,
          evRefundableArs: settle.refundableEvArs,
          deliveredKwh: settle.deliveredKwh,
          unplugVerificationRequired: true,
          evIncidentId: evInc.id
        };
      }

      booking.bookingStatus = 'cancelled';
      booking.paymentStatus = activeChargingSession ? 'partial_settlement_required' : 'cancelled';
      booking.cancellationSettlement = cancellationSettlement;

      state.serviceOrders
        .filter((o) => o.bookingId === booking.id && o.status !== 'cancelled' && o.status !== 'completed')
        .forEach((order) => {
          order.status = 'cancelled';
          order.events.push({
            type: 'service_cancelled_with_booking',
            at: state.referenceNowIso,
            actor: 'driver.session@demo.parkfinder.ar',
            note: 'Servicio cancelado junto con la reserva de estacionamiento (simulado).'
          });
          const off = (state.facilityOfferings[order.facilityId] || []).find((x) => x.serviceCode === order.serviceCode);
          if (off && off.usedSlots > 0) off.usedSlots--;
        });

      state.evSessions
        .filter((s) => s.bookingId === booking.id && s.status === 'reserved')
        .forEach((session) => {
          session.status = 'cancelled';
          session.events.push({
            type: 'ev_cancelled_with_booking',
            at: state.referenceNowIso,
            actor: 'driver.session@demo.parkfinder.ar',
            note: 'Sesión EV cancelada junto con la reserva de estacionamiento; cargador liberado.'
          });
        });

      save(state);
      return {
        ok: true,
        code: activeChargingSession ? 'BOOKING_CANCELLED_WITH_SAFE_EV_INTERRUPT' : 'BOOKING_CANCELLED',
        idempotentReplay: false,
        simulated: true,
        cancellationSettlement: cancellationSettlement,
        booking: deepClone(booking)
      };
    }

    // -------------------------------------------------------------------------
    // Operator Fulfillment & Per-Garage Catalog Configuration (AC-ADD-04)
    // -------------------------------------------------------------------------

    async function listFacilityServiceOrders(facilityId) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const orders = state.serviceOrders
        .filter((o) => o.facilityId === auth.facility.id)
        .map(deepClone);
      const incidents = state.serviceIncidents
        .filter((i) => i.facilityId === auth.facility.id)
        .map(deepClone);

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        facility: deepClone(auth.facility),
        offerings: deepClone(state.facilityOfferings[auth.facility.id] || []),
        orders: orders,
        incidents: incidents
      };
    }

    async function transitionServiceOrderStatus(facilityId, orderId, nextStatus, note) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const order = state.serviceOrders.find((o) => o.id === orderId);
      if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', simulated: true };
      if (order.facilityId !== auth.facility.id) {
        return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      }

      const parentBooking = state.bookings.find((b) => b.id === order.bookingId);
      if (parentBooking && parentBooking.bookingStatus === 'cancelled') {
        return { ok: false, code: 'BOOKING_CANCELLED_NO_RESURRECT', simulated: true };
      }

      if (nextStatus === 'in_progress' && order.consentGranted !== true) {
        return { ok: false, code: 'CONSENT_REQUIRED_BLOCKED', simulated: true };
      }

      // Cross-module electrical & movement safety interlock:
      // NEVER start washing or moving a vehicle while an EV charging session on the same booking is energizing!
      if (nextStatus === 'in_progress') {
        const activeEv = state.evSessions.find(
          (s) => s.bookingId === order.bookingId && s.status === 'charging'
        );
        if (activeEv) {
          return {
            ok: false,
            code: 'CONFLICT_ACTIVE_EV_CHARGING_SAFETY_LOCK',
            conflictingEvSessionId: activeEv.id,
            chargerId: activeEv.chargerId,
            simulated: true
          };
        }
      }

      if (!Domain.canTransitionServiceStatus(order.status, nextStatus)) {
        return {
          ok: false,
          code: 'INVALID_STATE_TRANSITION',
          fromStatus: order.status,
          toStatus: nextStatus,
          simulated: true
        };
      }

      order.status = nextStatus;
      if (nextStatus === 'assigned' && !order.assignedTo) {
        order.assignedTo = auth.actor.fullName;
      }
      if (nextStatus === 'delayed') {
        order.wasDelayed = true;
      }
      if (nextStatus === 'completed') {
        order.completedAt = state.referenceNowIso;
        const off = (state.facilityOfferings[order.facilityId] || []).find((x) => x.serviceCode === order.serviceCode);
        if (off && off.usedSlots > 0) off.usedSlots--;
      }

      order.events.push({
        type: 'service_' + nextStatus,
        at: state.referenceNowIso,
        actor: auth.actor.email,
        note: (note && String(note).trim()) || `Estado actualizado a ${nextStatus} (simulado).`
      });

      save(state);
      return { ok: true, code: 'STATUS_UPDATED', simulated: true, order: deepClone(order) };
    }

    async function updateFacilityServiceCatalog(facilityId, updatedOfferings) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const current = state.facilityOfferings[auth.facility.id] || [];
      (updatedOfferings || []).forEach((upd) => {
        const bp = Catalog.getBlueprint(upd.serviceCode);
        if (!bp || !bp.implemented) return;
        const existing = current.find((o) => o.serviceCode === upd.serviceCode);
        if (existing) {
          existing.enabled = Boolean(upd.enabled);
          existing.priceArs = Math.max(0, Math.round(Number(upd.priceArs || existing.priceArs)));
          existing.durationMin = Math.max(10, Math.round(Number(upd.durationMin || existing.durationMin)));
          existing.totalSlots = Math.max(0, Math.round(Number(upd.totalSlots != null ? upd.totalSlots : existing.totalSlots)));
          if (existing.usedSlots > existing.totalSlots) existing.usedSlots = existing.totalSlots;
        }
      });

      save(state);
      return { ok: true, code: 'CATALOG_UPDATED', simulated: true, offerings: deepClone(current) };
    }

    async function logServiceIncident(facilityId, payload) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const summary = String(p.summary || '').trim();
      if (!summary) return { ok: false, code: 'SUMMARY_REQUIRED', simulated: true };

      const order = p.orderId ? state.serviceOrders.find((o) => o.id === p.orderId && o.facilityId === auth.facility.id) : null;
      const inc = {
        id: 'SINC-2026-' + String(state.incidentSeq++).padStart(3, '0'),
        facilityId: auth.facility.id,
        orderId: order ? order.id : null,
        orderCode: order ? order.orderCode : null,
        bookingCode: order ? order.bookingCode : null,
        type: p.type || 'service_delay',
        summary: summary,
        createdAt: state.referenceNowIso,
        createdBy: auth.actor.email,
        simulated: true
      };
      state.serviceIncidents.unshift(inc);
      if (order) {
        order.events.push({
          type: 'service_incident_logged',
          at: state.referenceNowIso,
          actor: auth.actor.email,
          note: `${inc.id} (${inc.type}): ${summary}`
        });
      }
      save(state);
      return { ok: true, code: 'INCIDENT_CREATED', simulated: true, incident: deepClone(inc) };
    }

    // -------------------------------------------------------------------------
    // Operator EV Fleet & Charging Session Operations (Pilot)
    // -------------------------------------------------------------------------

    async function listFacilityEvOperations(facilityId) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const facChargers = state.chargers
        .filter((c) => c.facilityId === auth.facility.id)
        .map((c) => Object.assign({}, deepClone(c), {
          liveStatus: EvDomain.deriveChargerLiveStatus(c, state.evSessions, state.referenceNowIso)
        }));
      const facSessions = state.evSessions
        .filter((s) => s.facilityId === auth.facility.id)
        .map(deepClone);
      const facIncidents = state.evIncidents
        .filter((i) => i.facilityId === auth.facility.id)
        .map(deepClone);

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        evPilotEnabled: evPilotEnabled,
        facility: deepClone(auth.facility),
        chargers: facChargers,
        sessions: facSessions,
        incidents: facIncidents
      };
    }

    async function setChargerOperationalStatus(facilityId, chargerId, operationalStatus, reason) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const charger = state.chargers.find((c) => c.id === chargerId);
      if (!charger) return { ok: false, code: 'CHARGER_NOT_FOUND', simulated: true };
      if (charger.facilityId !== auth.facility.id) return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      if (operationalStatus !== 'available' && operationalStatus !== 'out_of_service') {
        return { ok: false, code: 'INVALID_CHARGER_STATUS', simulated: true };
      }

      charger.operationalStatus = operationalStatus;
      charger.outOfServiceReason = operationalStatus === 'out_of_service'
        ? (String(reason || '').trim() || 'Indisponibilidad operativa marcada por operador (simulado).')
        : null;

      save(state);
      return { ok: true, code: 'CHARGER_STATUS_UPDATED', simulated: true, charger: deepClone(charger) };
    }

    async function updateChargerTariff(facilityId, chargerId, pricePerKwhArs) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const charger = state.chargers.find((c) => c.id === chargerId);
      if (!charger) return { ok: false, code: 'CHARGER_NOT_FOUND', simulated: true };
      if (charger.facilityId !== auth.facility.id) return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };

      // NOTE: Never alters lockedPricePerKwhArs or lockedEstimatedCostArs of already-confirmed sessions!
      charger.pricePerKwhArs = Math.max(0, Math.round(Number(pricePerKwhArs)));
      save(state);
      return { ok: true, code: 'CHARGER_TARIFF_UPDATED', simulated: true, charger: deepClone(charger) };
    }

    async function startEvChargingSession(facilityId, evSessionId, note) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const session = state.evSessions.find((s) => s.id === evSessionId);
      if (!session) return { ok: false, code: 'EV_SESSION_NOT_FOUND', simulated: true };
      if (session.facilityId !== auth.facility.id) return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };

      const parentBooking = state.bookings.find((b) => b.id === session.bookingId);
      if (parentBooking && parentBooking.bookingStatus === 'cancelled') {
        return { ok: false, code: 'BOOKING_CANCELLED_NO_RESURRECT', simulated: true };
      }

      const charger = state.chargers.find((c) => c.id === session.chargerId);
      if (!charger || charger.operationalStatus === 'out_of_service') {
        return { ok: false, code: 'CHARGER_OUT_OF_SERVICE', simulated: true };
      }

      // Cross-module electrical & movement safety interlock:
      // NEVER energize an EV charger while a wash or vehicle movement service on the same booking is in progress!
      const activeWash = state.serviceOrders.find(
        (o) => o.bookingId === session.bookingId && o.status === 'in_progress'
      );
      if (activeWash) {
        return {
          ok: false,
          code: 'CONFLICT_ACTIVE_WASH_OR_MOVEMENT_SAFETY_LOCK',
          conflictingOrderId: activeWash.id,
          serviceCode: activeWash.serviceCode,
          simulated: true
        };
      }

      if (!EvDomain.canTransitionEvSession(session.status, 'charging')) {
        return { ok: false, code: 'INVALID_EV_TRANSITION', fromStatus: session.status, toStatus: 'charging', simulated: true };
      }

      session.status = 'charging';
      session.startedAt = state.referenceNowIso;
      session.deliveredKwh = 0;
      session.deliveredMinutes = 0;
      session.events.push({
        type: 'ev_charging_started',
        at: state.referenceNowIso,
        actor: auth.actor.email,
        note: (note && String(note).trim()) || `Inicio de carga simulada en ${session.chargerId} (plaza ${session.linkedBayLabel}).`
      });

      save(state);
      return { ok: true, code: 'EV_CHARGING_STARTED', simulated: true, session: deepClone(session) };
    }

    async function completeEvChargingSession(facilityId, evSessionId, payload) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const session = state.evSessions.find((s) => s.id === evSessionId);
      if (!session) return { ok: false, code: 'EV_SESSION_NOT_FOUND', simulated: true };
      if (session.facilityId !== auth.facility.id) return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      if (!EvDomain.canTransitionEvSession(session.status, 'completed')) {
        return { ok: false, code: 'INVALID_EV_TRANSITION', fromStatus: session.status, toStatus: 'completed', simulated: true };
      }

      const p = payload || {};
      session.status = 'completed';
      session.completedAt = state.referenceNowIso;
      session.deliveredKwh = p.deliveredKwh != null ? Number(p.deliveredKwh) : session.estimatedKwh;
      session.deliveredMinutes = p.deliveredMinutes != null ? Number(p.deliveredMinutes) : session.estimatedChargeMinutes;
      session.events.push({
        type: 'ev_charging_completed',
        at: state.referenceNowIso,
        actor: auth.actor.email,
        note: (p.note && String(p.note).trim()) || `Carga simulada finalizada (${session.deliveredKwh} kWh est. en ${session.deliveredMinutes} min). Tarifa congelada: ARS ${session.lockedPricePerKwhArs}/kWh.`
      });

      save(state);
      return { ok: true, code: 'EV_CHARGING_COMPLETED', simulated: true, session: deepClone(session) };
    }

    async function interruptEvChargingSession(facilityId, evSessionId, payload) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const session = state.evSessions.find((s) => s.id === evSessionId);
      if (!session) return { ok: false, code: 'EV_SESSION_NOT_FOUND', simulated: true };
      if (session.facilityId !== auth.facility.id) return { ok: false, code: 'FOREIGN_FACILITY', simulated: true };
      if (!EvDomain.canTransitionEvSession(session.status, 'interrupted')) {
        return { ok: false, code: 'INVALID_EV_TRANSITION', fromStatus: session.status, toStatus: 'interrupted', simulated: true };
      }

      const p = payload || {};
      const reason = String(p.reason || 'Interrupción operativa de carga (simulada).').trim();
      session.status = 'interrupted';
      session.completedAt = state.referenceNowIso;
      session.interruptionReason = reason;
      session.deliveredKwh = p.deliveredKwh != null ? Number(p.deliveredKwh) : Number((session.estimatedKwh * 0.45).toFixed(1));
      session.deliveredMinutes = p.deliveredMinutes != null ? Number(p.deliveredMinutes) : Math.max(5, Math.round(session.estimatedChargeMinutes * 0.45));
      session.events.push({
        type: 'ev_charging_interrupted',
        at: state.referenceNowIso,
        actor: auth.actor.email,
        note: `Carga interrumpida (${session.deliveredKwh} kWh est. parciales). Motivo: ${reason}`
      });

      if (p.markChargerOutOfService === true) {
        const charger = state.chargers.find((c) => c.id === session.chargerId);
        if (charger) {
          charger.operationalStatus = 'out_of_service';
          charger.outOfServiceReason = reason;
        }
      }

      // Automatically record an auditable EV incident on interruption
      const inc = {
        id: 'EVINC-2026-' + String(state.evIncidentSeq++).padStart(3, '0'),
        facilityId: auth.facility.id,
        chargerId: session.chargerId,
        evSessionId: session.id,
        sessionCode: session.sessionCode,
        type: p.incidentType || 'charging_interrupted',
        summary: reason,
        createdAt: state.referenceNowIso,
        createdBy: auth.actor.email,
        simulated: true
      };
      state.evIncidents.unshift(inc);

      save(state);
      return { ok: true, code: 'EV_CHARGING_INTERRUPTED', simulated: true, session: deepClone(session), incident: deepClone(inc) };
    }

    async function logEvIncident(facilityId, payload) {
      const state = load();
      const auth = ensureOperator(state, facilityId);
      if (!auth.ok) return auth;

      const p = payload || {};
      const summary = String(p.summary || '').trim();
      if (!summary) return { ok: false, code: 'SUMMARY_REQUIRED', simulated: true };

      const inc = {
        id: 'EVINC-2026-' + String(state.evIncidentSeq++).padStart(3, '0'),
        facilityId: auth.facility.id,
        chargerId: p.chargerId || null,
        evSessionId: p.evSessionId || null,
        sessionCode: p.sessionCode || null,
        type: p.type || 'charger_fault',
        summary: summary,
        createdAt: state.referenceNowIso,
        createdBy: auth.actor.email,
        simulated: true
      };
      state.evIncidents.unshift(inc);

      if (p.markChargerOutOfService === true && p.chargerId) {
        const charger = state.chargers.find((c) => c.id === p.chargerId && c.facilityId === auth.facility.id);
        if (charger) {
          charger.operationalStatus = 'out_of_service';
          charger.outOfServiceReason = summary;
        }
      }

      save(state);
      return { ok: true, code: 'EV_INCIDENT_CREATED', simulated: true, incident: deepClone(inc) };
    }

    async function getPilotMetrics(facilityId) {
      const state = load();
      const targetFac = facilityId || null;
      const bookings = targetFac ? state.bookings.filter((b) => b.facilityId === targetFac) : state.bookings;
      const orders = targetFac ? state.serviceOrders.filter((o) => o.facilityId === targetFac) : state.serviceOrders;
      const incidents = targetFac ? state.serviceIncidents.filter((i) => i.facilityId === targetFac) : state.serviceIncidents;
      const chargers = targetFac ? state.chargers.filter((c) => c.facilityId === targetFac) : state.chargers;
      const evSessions = targetFac ? state.evSessions.filter((s) => s.facilityId === targetFac) : state.evSessions;
      const evIncidents = targetFac ? state.evIncidents.filter((i) => i.facilityId === targetFac) : state.evIncidents;

      return {
        ok: true,
        code: 'OK',
        simulated: true,
        evPilotEnabled: evPilotEnabled,
        metrics: Domain.computePilotKpis(bookings, orders, incidents),
        evMetrics: EvDomain.computeEvMetrics(chargers, evSessions, evIncidents),
        plannedV31: Catalog.listPlannedV31Blueprints().map(deepClone)
      };
    }

    async function resetDemoData() {
      const fresh = createSeedState();
      save(fresh);
      return getContext();
    }

    return {
      adapterName: 'SyntheticAddonsAdapter',
      isSimulated: true,
      isEvPilotEnabled: isEvPilotEnabled,
      setEvPilotEnabled: setEvPilotEnabled,
      getContext: getContext,
      setSimulatedActor: setSimulatedActor,
      listFacilityCatalog: listFacilityCatalog,
      listFacilityChargers: listFacilityChargers,
      quoteBookingWithAddons: quoteBookingWithAddons,
      simulateServiceSlotDepletion: simulateServiceSlotDepletion,
      confirmBookingWithAddons: confirmBookingWithAddons,
      listSessionBookings: listSessionBookings,
      cancelServiceOrder: cancelServiceOrder,
      cancelEvSessionOnly: cancelEvSessionOnly,
      cancelFullBooking: cancelFullBooking,
      listFacilityServiceOrders: listFacilityServiceOrders,
      transitionServiceOrderStatus: transitionServiceOrderStatus,
      updateFacilityServiceCatalog: updateFacilityServiceCatalog,
      logServiceIncident: logServiceIncident,
      listFacilityEvOperations: listFacilityEvOperations,
      setChargerOperationalStatus: setChargerOperationalStatus,
      updateChargerTariff: updateChargerTariff,
      startEvChargingSession: startEvChargingSession,
      completeEvChargingSession: completeEvChargingSession,
      interruptEvChargingSession: interruptEvChargingSession,
      logEvIncident: logEvIncident,
      getPilotMetrics: getPilotMetrics,
      resetDemoData: resetDemoData
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    createSeedState: createSeedState,
    createSyntheticAddonsAdapter: createSyntheticAddonsAdapter
  };
}));
