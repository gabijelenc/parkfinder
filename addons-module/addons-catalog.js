/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity Independent Module · PF-D29)
 * addons-catalog.js — Extensible service registry (3 active V3 + 4 planned V3.1)
 *
 * Design:
 *   Single extensible registry describing atomic service components, resource
 *   pools (separated from physical parking bays), consent flags, and capability
 *   prerequisites.
 *   - V3 active services: exterior_wash, full_wash, interior_vacuum.
 *   - V3.1 planned blueprints (NOT implemented, non-selectable):
 *     wax_detailing, ev_charging, tire_pressure, valet_parking.
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ParkFinderAddonsCatalog = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SERVICE_BLUEPRINTS = [
    // --- V3 Priority Pilot Services (Implemented in synthetic module) ---
    {
      code: 'exterior_wash',
      decisionRef: 'PF-D29 / V3-C06',
      releaseStage: 'v3_pilot',
      implemented: true,
      category: 'cleaning',
      components: ['exterior_cleaning'],
      resourcePoolType: 'wash_bay',
      defaultDurationMin: 35,
      bufferMin: 10,
      defaultPriceArs: 8500,
      supportedVehicles: ['motorcycle', 'car', 'suv', 'van'],
      vehiclePriceFactors: { motorcycle: 0.65, car: 1.0, suv: 1.25, van: 1.45 },
      requiresVehicleAccessConsent: false,
      requiresVehicleMovementConsent: true,
      conditionsKey: 'cond_exterior_wash',
      futureCapabilities: []
    },
    {
      code: 'interior_vacuum',
      decisionRef: 'PF-D29 / V3-C07',
      releaseStage: 'v3_pilot',
      implemented: true,
      category: 'cleaning',
      components: ['interior_cleaning'],
      resourcePoolType: 'cleaning_station',
      defaultDurationMin: 30,
      bufferMin: 10,
      defaultPriceArs: 7000,
      supportedVehicles: ['car', 'suv', 'van'], // Motorcycles incompatible
      vehiclePriceFactors: { car: 1.0, suv: 1.25, van: 1.4 },
      requiresVehicleAccessConsent: true,
      requiresVehicleMovementConsent: false,
      conditionsKey: 'cond_interior_vacuum',
      futureCapabilities: []
    },
    {
      code: 'full_wash',
      decisionRef: 'PF-D29 / V3-C06',
      releaseStage: 'v3_pilot',
      implemented: true,
      category: 'cleaning',
      components: ['exterior_cleaning', 'interior_cleaning'],
      resourcePoolType: 'wash_bay',
      defaultDurationMin: 70,
      bufferMin: 15,
      defaultPriceArs: 13500,
      supportedVehicles: ['car', 'suv', 'van'], // Motorcycles incompatible
      vehiclePriceFactors: { car: 1.0, suv: 1.25, van: 1.45 },
      requiresVehicleAccessConsent: true,
      requiresVehicleMovementConsent: true,
      conditionsKey: 'cond_full_wash',
      futureCapabilities: []
    },

    // --- V3.1 Extensible Architecture Blueprints (NOT IMPLEMENTED — Metadata Only) ---
    {
      code: 'wax_detailing',
      decisionRef: 'PF-D29 / V31-C01',
      releaseStage: 'v31_planned',
      implemented: false,
      category: 'detailing',
      components: ['exterior_cleaning', 'surface_wax_detailing'],
      resourcePoolType: 'detailing_bay',
      defaultDurationMin: 150,
      bufferMin: 20,
      defaultPriceArs: null,
      supportedVehicles: ['car', 'suv'],
      vehiclePriceFactors: {},
      requiresVehicleAccessConsent: true,
      requiresVehicleMovementConsent: true,
      conditionsKey: 'cond_planned_v31',
      futureCapabilities: ['extended_bay_slot', 'pre_service_surface_inspection', 'custody_policy']
    },
    {
      code: 'ev_charging',
      decisionRef: 'PF-D29 / V31-C02',
      releaseStage: 'v31_planned',
      implemented: false,
      category: 'energy',
      components: ['ev_energy_session'],
      resourcePoolType: 'ev_charger',
      defaultDurationMin: 60,
      bufferMin: 5,
      defaultPriceArs: null,
      supportedVehicles: ['car', 'suv'],
      vehiclePriceFactors: {},
      requiresVehicleAccessConsent: false,
      requiresVehicleMovementConsent: false,
      conditionsKey: 'cond_planned_v31',
      futureCapabilities: ['connector_type_compatibility', 'charger_capacity_allocation', 'kwh_or_time_metering', 'electrical_safety_protocol']
    },
    {
      code: 'tire_pressure',
      decisionRef: 'PF-D29 / V31-C03',
      releaseStage: 'v31_planned',
      implemented: false,
      category: 'maintenance',
      components: ['tire_pressure_check'],
      resourcePoolType: 'air_station',
      defaultDurationMin: 15,
      bufferMin: 5,
      defaultPriceArs: null,
      supportedVehicles: ['motorcycle', 'car', 'suv', 'van'],
      vehiclePriceFactors: {},
      requiresVehicleAccessConsent: false,
      requiresVehicleMovementConsent: false,
      conditionsKey: 'cond_planned_v31',
      futureCapabilities: ['oem_psi_spec_lookup', 'calibrated_gauge_verification']
    },
    {
      code: 'valet_parking',
      decisionRef: 'PF-D29 / V31-C04',
      releaseStage: 'v31_planned',
      implemented: false,
      category: 'mobility',
      components: ['valet_custody_handover'],
      resourcePoolType: 'valet_staff',
      defaultDurationMin: 10,
      bufferMin: 10,
      defaultPriceArs: null,
      supportedVehicles: ['car', 'suv', 'van'],
      vehiclePriceFactors: {},
      requiresVehicleAccessConsent: true,
      requiresVehicleMovementConsent: true,
      conditionsKey: 'cond_planned_v31',
      futureCapabilities: ['authorized_valet_role', 'key_custody_ledger', 'damage_handover_checklist']
    }
  ];

  const BLUEPRINTS_BY_CODE = SERVICE_BLUEPRINTS.reduce(function (acc, item) {
    acc[item.code] = item;
    return acc;
  }, {});

  function getBlueprint(code) {
    return BLUEPRINTS_BY_CODE[code] || null;
  }

  function listImplementedBlueprints() {
    return SERVICE_BLUEPRINTS.filter((b) => b.implemented === true);
  }

  function listPlannedV31Blueprints() {
    return SERVICE_BLUEPRINTS.filter((b) => b.implemented === false);
  }

  return {
    SERVICE_BLUEPRINTS: SERVICE_BLUEPRINTS,
    BLUEPRINTS_BY_CODE: BLUEPRINTS_BY_CODE,
    getBlueprint: getBlueprint,
    listImplementedBlueprints: listImplementedBlueprints,
    listPlannedV31Blueprints: listPlannedV31Blueprints
  };
}));
