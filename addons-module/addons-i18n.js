/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity Independent Module · PF-D29)
 * addons-i18n.js — Bilingual ES/EN dictionary and ARS/BA time formatters
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ParkFinderAddonsI18n = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BA_TIMEZONE = 'America/Argentina/Buenos_Aires';

  const DICTIONARY = {
    es: {
      appTitle: 'parkFinder · Servicios Complementarios V3 (Add-ons)',
      conceptLeft: 'URBAN MINIMAL · V0.2 · ADD-ONS V3 (PF-D29)',
      conceptRight: 'Módulo independiente Antigravity · datos sintéticos · sin cobros ni integración backend',
      moduleTag: 'Add-ons V3',
      navDriver: 'Checkout opcional',
      navOperator: 'Prestación operador',
      navMetrics: 'Métricas piloto',
      toggleTheme: 'Cambiar tema claro/oscuro',
      toggleLang: 'Cambiar idioma',
      openSimControl: 'Control de escenario QA',
      simChip: 'Simulado local',
      syntheticTag: 'SINTÉTICO',
      simulatedTag: 'SIMULADO',
      optionalTag: 'Opcional',
      notAvailable: 'N/A',

      // Services names & descriptions
      svc_exterior_wash_name: 'Lavado exterior',
      svc_exterior_wash_desc: 'Lavado de carrocería, vidrios externos y secado manual en dársena dedicada.',
      svc_interior_vacuum_name: 'Aspirado y limpieza interior',
      svc_interior_vacuum_desc: 'Aspirado completo de habitáculo, alfombras, tablero y vidrios internos.',
      svc_full_wash_name: 'Lavado completo',
      svc_full_wash_desc: 'Incluye lavado exterior + aspirado y limpieza interior en una sola orden sin cargos duplicados.',
      svc_wax_detailing_name: 'Encerado y detailing',
      svc_wax_detailing_desc: 'Requiere dársena extendida, inspección previa de superficie y política de custodia.',
      svc_ev_charging_name: 'Carga de vehículos eléctricos',
      svc_ev_charging_desc: 'Requiere compatibilidad de conector, capacidad de cargador, medición y protocolo eléctrico.',
      svc_tire_pressure_name: 'Control de presión de neumáticos',
      svc_tire_pressure_desc: 'Requiere verificación de especificación PSI del fabricante y calibración certificada.',
      svc_valet_parking_name: 'Valet parking',
      svc_valet_parking_desc: 'Requiere personal autorizado, registro de custodia de llaves y checklist de recepción.',

      // Service conditions
      cond_exterior_wash: 'Requiere movimiento del vehículo hacia dársena de lavado. Sin acceso al habitáculo.',
      cond_interior_vacuum: 'Requiere entrega de llaves y acceso al habitáculo. Sin movimiento del vehículo.',
      cond_full_wash: 'Incluye ambos componentes (exterior + interior). Requiere acceso y movimiento del vehículo.',
      cond_planned_v31: 'No implementado en V3 académica (backlog V3.1 · PF-D29).',

      // Components
      comp_exterior_cleaning: 'Limpieza exterior',
      comp_interior_cleaning: 'Limpieza interior',
      comp_surface_wax_detailing: 'Encerado / detailing',
      comp_ev_energy_session: 'Carga eléctrica EV',
      comp_tire_pressure_check: 'Presión neumáticos',
      comp_valet_custody_handover: 'Custodia valet',

      // Driver view
      driverKicker: 'Reserva con servicios opcionales · PF-D29 / AC-ADD-01–06',
      driverTitle: 'Confirmá tu estadía y sumá servicios si los necesitás',
      driverSubtitle: 'La reserva de estacionamiento funciona sin pasos extra. Los servicios complementarios nunca se preseleccionan.',
      scenarioPanelTitle: 'Escenario de reserva (simulación QA)',
      scenarioGarageLabel: 'Cochera',
      scenarioVehicleLabel: 'Vehículo del perfil',
      scenarioDurationLabel: 'Duración de estadía',
      scenarioPaymentLabel: 'Modalidad de pago',
      payOptGarage: 'Pagar en cochera (pendiente · sin cobro online)',
      payOptDemo: 'Pago simulado interno (demo · sin cobro real)',
      mpDisabledNotice: 'Mercado Pago deshabilitado en V3 académica (PF-D30).',
      veh_motorcycle: 'Moto (1,15 m)',
      veh_car: 'Auto (1,45 m)',
      veh_suv: 'SUV (1,80 m)',
      veh_van: 'Utilitario / Van (2,15 m)',
      addonsSectionTitle: 'Servicios complementarios opcionales',
      addonsSectionSubtitle: 'Acceso discreto y voluntario. Cupos de servicio separados de las plazas de estacionamiento.',
      noServicesInGarage: 'Esta cochera no ofrece servicios complementarios activos. Podés confirmar tu estacionamiento normalmente.',
      selectedBadge: 'Seleccionado',
      availableSlotsLabel: 'cupos de servicio libres',
      noSlotsLabel: 'Sin cupo de servicio',
      durationPrefix: 'Duración',
      minStayPrefix: 'Estadía mín.',
      addBtn: 'Agregar',
      removeBtn: 'Quitar',
      incompatibleBtn: 'No compatible',
      overlapReplacedBanner: 'Anti-duplicación (AC-ADD-02):',
      overlapFullReplacedSub: 'Al elegir Lavado completo se quitaron automáticamente los servicios parciales ya incluidos para evitar cobrar componentes duplicados.',
      overlapSubReplacedFull: 'Al elegir un servicio parcial se quitó Lavado completo para evitar componentes duplicados.',

      // Eligibility reasons
      elig_VEHICLE_UNSUPPORTED: 'No disponible para este tipo de vehículo.',
      elig_STAY_TOO_SHORT: 'Tu estadía es más corta que la duración + margen del servicio.',
      elig_NO_SERVICE_SLOT: 'Sin cupos de servicio disponibles en esta ventana (tu plaza de estacionamiento sigue libre).',
      elig_DISABLED_IN_FACILITY: 'Servicio deshabilitado en esta cochera.',
      elig_NOT_IMPLEMENTED_V31: 'No implementado en V3 (arquitectura V3.1).',

      // Consent & Quote summary
      consentTitle: 'Consentimiento explícito del vehículo (AC-ADD-04)',
      consentTextAccessAndMove: 'Autorizo expresamente al operador asignado a acceder al habitáculo y mover el vehículo dentro de la cochera exclusivamente para prestar el servicio seleccionado. (Simulado — sin efecto legal real).',
      consentTextMoveOnly: 'Autorizo expresamente al operador asignado a mover el vehículo hasta la dársena de lavado dentro de la cochera. (Simulado — sin efecto legal real).',
      consentTextAccessOnly: 'Autorizo expresamente al operador asignado a acceder al habitáculo para realizar el aspirado en la plaza. (Simulado — sin efecto legal real).',
      consentMissingError: 'Para reservar con servicios complementarios debés otorgar consentimiento explícito, o bien quitar el servicio y confirmar solo estacionamiento.',
      summaryTitle: 'Resumen de cotización',
      quoteVersionLabel: 'Cotización versionada',
      parkingSubtotalLabel: 'Estacionamiento',
      addonsSubtotalLabel: 'Servicios opcionales',
      grandTotalLabel: 'Total estimado',
      noAddonsSelectedNote: 'Solo estacionamiento · sin servicios adicionales seleccionados.',
      revalidationTitle: 'Cotización desactualizada por cambio de parámetros',
      revalidationBody: 'Cambiaste cochera, vehículo o duración. Revalidá disponibilidad y precio antes de confirmar (AC-ADD-02).',
      revalidateBtn: 'Revalidar cotización (simulado)',
      slotContentionTitle: 'El cupo del servicio seleccionado ya no está disponible',
      slotContentionBody: 'Otro conductor tomó el último turno de servicio. Tu plaza de estacionamiento sigue protegida: podés recotizar y continuar solo con estacionamiento con tu consentimiento.',
      acceptParkingOnlyBtn: 'Aceptar recotización solo estacionamiento',
      confirmBookingBtn: 'Confirmar reserva (simulado)',
      confirmParkingOnlyBtn: 'Confirmar solo estacionamiento (simulado)',
      simulateSlotLossBtn: 'Simular cupo de servicio agotado (QA)',
      v31RoadmapSummary: 'Arquitectura extensible V3.1 (4 servicios no implementados en V3)',
      v31RoadmapNote: 'Registrados únicamente como contratos de catálogo futuro (PF-D29). No son seleccionables ni ejecutan hardware o cobros.',
      plannedBadge: 'Planificado V3.1 · No implementado',

      // Recent bookings (driver self-service cancellation AC-ADD-05)
      recentBookingsTitle: 'Reservas sintéticas creadas en esta sesión',
      recentBookingsEmpty: 'Todavía no creaste reservas en esta sesión. Confirmá solo estacionamiento o con un servicio opcional.',
      cancelServiceOnlyBtn: 'Cancelar solo servicio',
      cancelWholeBookingBtn: 'Cancelar reserva completa',
      bookingCancelledNote: 'Reserva cancelada · cupos liberados de forma idempotente (no se puede reactivar).',
      serviceCancelledKeepParkingNote: 'Servicio cancelado · tu reserva de estacionamiento permanece confirmada.',

      // Operator View (AC-ADD-04)
      opKicker: 'Panel de prestación de servicios · AC-ADD-04',
      opTitle: 'Órdenes de servicio y catálogo por cochera',
      opSubtitle: 'Gestioná estados de lavado y aspirado solo para tu cochera asignada, verificando consentimiento explícito del conductor.',
      configCatalogBtn: 'Configurar catálogo de cochera',
      opActorLabel: 'Operador simulado',
      opFilterAll: 'Todas',
      opFilterActive: 'Pendientes / En curso',
      opFilterCompleted: 'Completadas',
      opFilterIssues: 'Incidencias / Canceladas',
      noOrdersMsg: 'No hay órdenes de servicio para esta cochera en el filtro elegido.',
      consentVerifiedBadge: 'Consentimiento verificado',
      consentMissingBadge: 'Sin consentimiento · bloqueado',
      svcStatus_requested: 'Solicitado',
      svcStatus_assigned: 'Asignado',
      svcStatus_in_progress: 'En curso',
      svcStatus_delayed: 'Demorado',
      svcStatus_completed: 'Completado',
      svcStatus_incomplete: 'Incompleto',
      svcStatus_cancelled: 'Cancelado',
      actAssign: 'Asignar',
      actStart: 'Iniciar servicio',
      actComplete: 'Completar',
      actDelay: 'Marcar demora',
      actIncomplete: 'Marcar incompleto',
      actLogIncident: 'Registrar incidencia',
      opNoConsentError: 'No se permite iniciar ni mover el vehículo sin consentimiento explícito registrado (AC-ADD-04).',
      opAccessDeniedTitle: 'Acceso restringido a prestación de servicios',
      opAccessDeniedBody: 'El actor simulado tiene rol "driver" y no está autorizado para operar órdenes de servicio ni configurar el catálogo de una cochera (AC-ADD-04).',
      restoreOperatorBtn: 'Volver al operador asignado (simulado)',

      // Facility catalog config modal
      catalogModalTitle: 'Catálogo de servicios de la cochera (simulado)',
      catalogModalDesc: 'Habilitá servicios y ajustá cupos, duración o tarifa. Los cambios nunca modifican cotizaciones ya confirmadas (V3-C04 / AC-ADD-02).',
      cfgEnabledLabel: 'Activo en esta cochera',
      cfgPriceLabel: 'Tarifa base ARS',
      cfgDurationLabel: 'Duración (min)',
      cfgSlotsLabel: 'Cupos simultáneos (recurso separado)',
      saveCatalogBtn: 'Guardar catálogo (simulado)',

      // Service incident modal
      incModalTitle: 'Incidencia de servicio complementario (simulado)',
      incTypeLabel: 'Tipo de incidencia',
      incType_service_delay: 'Demora respecto a la salida del vehículo',
      incType_vehicle_damage_report: 'Reporte de daño o custodia del vehículo',
      incType_incomplete_service: 'Prestación incompleta / incumplimiento',
      incType_consent_missing_blocked: 'Bloqueo por ausencia de consentimiento',
      incSummaryLabel: 'Detalle y acción de contención',
      incSummaryPlaceholder: 'Describí lo ocurrido, notificación al conductor y tratamiento propuesto (sin reembolso real).',
      saveIncidentBtn: 'Registrar incidencia (simulado)',

      // Metrics View (AC-ADD-07)
      metricsKicker: 'Indicadores piloto de Add-ons · AC-ADD-07',
      metricsTitle: 'Métricas sintéticas del piloto',
      metricsSubtitle: 'Cálculo determinístico sobre órdenes locales sintéticas. Devuelve N/A si el denominador es cero; no afirma resultados de mercado.',
      metricsDisclaimerTitle: 'Datos 100% sintéticos y simulados (PF-D29 / AC-ADD-07)',
      metricsDisclaimerBody: 'Estas métricas validan las fórmulas del piloto (attach rate, importe incremental estimado, puntualidad e incidencias) sin representar demanda real ni cobros efectivos.',
      kpiAttachRate: 'Attach rate (tasa de adhesión)',
      kpiIncrementalArs: 'Importe incremental estimado',
      kpiOnTimeRate: 'Cumplimiento a tiempo',
      kpiIncidentRate: 'Tasa de incidencias de servicio',
      kpiOrdersBreakdown: 'Distribución por servicio (V3)',
      extArchTitle: 'Arquitectura extensible preparada para V3.1 (no implementada)',
      extArchColService: 'Servicio futuro (PF-D29)',
      extArchColPool: 'Pool de recursos',
      extArchColConsent: 'Consentimiento',
      extArchColPrereqs: 'Controles requeridos antes de activar',

      // Simulation dialog & misc
      simDialogTitle: 'Selector de actor y entorno QA (simulado)',
      simDialogDesc: 'Cambiá el actor para probar permisos del panel de prestación de servicios o reiniciá el dataset sintético.',
      actorObelisco: 'Operador asignado — Garage Obelisco Centro',
      actorRecoleta: 'Operador otra cochera — Garage Recoleta Centro',
      actorDriverBlocked: 'Conductor (rol driver — bloqueado en panel operador)',
      applyBtn: 'Aplicar',
      resetDemoBtn: 'Restablecer datos demo',
      cancelBtn: 'Cancelar',
      closeBtn: 'Cerrar',
      hoursUnit: 'h',
      minUnit: 'min',
      footerNote: 'Add-ons V3 (PF-D29) · Módulo independiente Antigravity · SHA base 5738e03 · Datos sintéticos · Mercado Pago deshabilitado · Pendiente de integración con Codex.'
    },

    en: {
      appTitle: 'parkFinder · V3 Complementary Services (Add-ons)',
      conceptLeft: 'URBAN MINIMAL · V0.2 · V3 ADD-ONS (PF-D29)',
      conceptRight: 'Antigravity standalone module · synthetic data · no charges or backend integration',
      moduleTag: 'V3 Add-ons',
      navDriver: 'Optional checkout',
      navOperator: 'Operator fulfillment',
      navMetrics: 'Pilot metrics',
      toggleTheme: 'Toggle light/dark theme',
      toggleLang: 'Switch language',
      openSimControl: 'QA scenario control',
      simChip: 'Local simulation',
      syntheticTag: 'SYNTHETIC',
      simulatedTag: 'SIMULATED',
      optionalTag: 'Optional',
      notAvailable: 'N/A',

      // Services names & descriptions
      svc_exterior_wash_name: 'Exterior wash',
      svc_exterior_wash_desc: 'Body wash, exterior glass cleaning, and hand dry in a dedicated wash bay.',
      svc_interior_vacuum_name: 'Interior vacuum & cleaning',
      svc_interior_vacuum_desc: 'Full cabin vacuuming, floor mats, dashboard wipe-down, and interior glass.',
      svc_full_wash_name: 'Full wash',
      svc_full_wash_desc: 'Includes exterior wash + interior vacuum in a single order with zero duplicate charges.',
      svc_wax_detailing_name: 'Wax & detailing',
      svc_wax_detailing_desc: 'Requires extended bay slot, pre-service surface inspection, and custody policy.',
      svc_ev_charging_name: 'EV charging',
      svc_ev_charging_desc: 'Requires connector compatibility, charger capacity allocation, metering, and electrical safety protocol.',
      svc_tire_pressure_name: 'Tire pressure check',
      svc_tire_pressure_desc: 'Requires OEM PSI specification verification and calibrated gauge check.',
      svc_valet_parking_name: 'Valet parking',
      svc_valet_parking_desc: 'Requires authorized staff, key custody ledger, and handover inspection checklist.',

      // Conditions
      cond_exterior_wash: 'Requires moving the vehicle to the wash bay. No cabin access required.',
      cond_interior_vacuum: 'Requires key handover and cabin access. Vehicle stays in its assigned bay.',
      cond_full_wash: 'Includes both components (exterior + interior). Requires cabin access and vehicle movement.',
      cond_planned_v31: 'Not implemented in academic V3 (V3.1 backlog · PF-D29).',

      // Components
      comp_exterior_cleaning: 'Exterior cleaning',
      comp_interior_cleaning: 'Interior cleaning',
      comp_surface_wax_detailing: 'Wax / detailing',
      comp_ev_energy_session: 'EV charging session',
      comp_tire_pressure_check: 'Tire pressure',
      comp_valet_custody_handover: 'Valet custody',

      // Driver view
      driverKicker: 'Booking with optional services · PF-D29 / AC-ADD-01–06',
      driverTitle: 'Confirm your stay and add optional services if needed',
      driverSubtitle: 'Parking-only reservations add zero mandatory steps. Complementary services are never preselected.',
      scenarioPanelTitle: 'Booking scenario (QA simulation)',
      scenarioGarageLabel: 'Garage',
      scenarioVehicleLabel: 'Profile vehicle',
      scenarioDurationLabel: 'Stay duration',
      scenarioPaymentLabel: 'Payment method',
      payOptGarage: 'Pay at garage (pending · no online charge)',
      payOptDemo: 'Internal simulated payment (demo · no real charge)',
      mpDisabledNotice: 'Mercado Pago disabled for academic V3 (PF-D30).',
      veh_motorcycle: 'Motorcycle (1.15 m)',
      veh_car: 'Car (1.45 m)',
      veh_suv: 'SUV (1.80 m)',
      veh_van: 'Van (2.15 m)',
      addonsSectionTitle: 'Optional complementary services',
      addonsSectionSubtitle: 'Discreet, opt-in selection. Service slots are managed separately from parking bays.',
      noServicesInGarage: 'This garage has no active complementary services. You can confirm your parking stay normally.',
      selectedBadge: 'Selected',
      availableSlotsLabel: 'service slots available',
      noSlotsLabel: 'No service slots left',
      durationPrefix: 'Duration',
      minStayPrefix: 'Min. stay',
      addBtn: 'Add',
      removeBtn: 'Remove',
      incompatibleBtn: 'Incompatible',
      overlapReplacedBanner: 'Anti-duplication (AC-ADD-02):',
      overlapFullReplacedSub: 'Selecting Full wash automatically removed overlapping single services so components are never billed twice.',
      overlapSubReplacedFull: 'Selecting a single service automatically removed Full wash to avoid duplicate components.',

      // Eligibility reasons
      elig_VEHICLE_UNSUPPORTED: 'Not compatible with this vehicle type.',
      elig_STAY_TOO_SHORT: 'Your stay is shorter than the service duration plus buffer.',
      elig_NO_SERVICE_SLOT: 'No service slots available in this window (your parking bay remains available).',
      elig_DISABLED_IN_FACILITY: 'Service disabled at this garage.',
      elig_NOT_IMPLEMENTED_V31: 'Not implemented in V3 (V3.1 extensible blueprint).',

      // Consent & Quote summary
      consentTitle: 'Explicit vehicle consent (AC-ADD-04)',
      consentTextAccessAndMove: 'I explicitly authorize the assigned operator to access the cabin and move my vehicle inside the garage solely to perform the selected service. (Simulated — no legal effect).',
      consentTextMoveOnly: 'I explicitly authorize the assigned operator to move my vehicle to the on-site wash bay. (Simulated — no legal effect).',
      consentTextAccessOnly: 'I explicitly authorize the assigned operator to access the cabin to perform interior vacuuming in the bay. (Simulated — no legal effect).',
      consentMissingError: 'Explicit vehicle consent is required to book with services, or remove the service to confirm parking only.',
      summaryTitle: 'Quote summary',
      quoteVersionLabel: 'Versioned quote',
      parkingSubtotalLabel: 'Parking',
      addonsSubtotalLabel: 'Optional services',
      grandTotalLabel: 'Estimated total',
      noAddonsSelectedNote: 'Parking only · no optional services selected.',
      revalidationTitle: 'Quote invalidated after parameter change',
      revalidationBody: 'You changed garage, vehicle, or stay duration. Revalidate availability and price before confirming (AC-ADD-02).',
      revalidateBtn: 'Revalidate quote (simulated)',
      slotContentionTitle: 'Selected service slot is no longer available',
      slotContentionBody: 'Another driver took the last service slot. Your parking bay is still protected: accept a re-quote to proceed with parking only.',
      acceptParkingOnlyBtn: 'Accept parking-only re-quote',
      confirmBookingBtn: 'Confirm booking (simulated)',
      confirmParkingOnlyBtn: 'Confirm parking only (simulated)',
      simulateSlotLossBtn: 'Simulate service slot contention (QA)',
      v31RoadmapSummary: 'V3.1 extensible architecture (4 services not implemented in V3)',
      v31RoadmapNote: 'Registered strictly as future catalog contracts (PF-D29). Non-selectable; no hardware or real billing.',
      plannedBadge: 'Planned V3.1 · Not implemented',

      // Recent bookings
      recentBookingsTitle: 'Synthetic bookings created in this session',
      recentBookingsEmpty: 'No bookings created in this session yet. Confirm parking-only or with an optional service.',
      cancelServiceOnlyBtn: 'Cancel service only',
      cancelWholeBookingBtn: 'Cancel full booking',
      bookingCancelledNote: 'Booking cancelled · slots released idempotently (cannot be resurrected).',
      serviceCancelledKeepParkingNote: 'Service cancelled · your parking booking remains confirmed.',

      // Operator View
      opKicker: 'Service fulfillment panel · AC-ADD-04',
      opTitle: 'Service orders & per-garage catalog',
      opSubtitle: 'Track wash and vacuum fulfillment for your assigned garage only, verifying explicit driver consent.',
      configCatalogBtn: 'Configure garage catalog',
      opActorLabel: 'Simulated operator',
      opFilterAll: 'All',
      opFilterActive: 'Pending / Active',
      opFilterCompleted: 'Completed',
      opFilterIssues: 'Issues / Cancelled',
      noOrdersMsg: 'No service orders match this filter for your garage.',
      consentVerifiedBadge: 'Consent verified',
      consentMissingBadge: 'Consent missing · blocked',
      svcStatus_requested: 'Requested',
      svcStatus_assigned: 'Assigned',
      svcStatus_in_progress: 'In progress',
      svcStatus_delayed: 'Delayed',
      svcStatus_completed: 'Completed',
      svcStatus_incomplete: 'Incomplete',
      svcStatus_cancelled: 'Cancelled',
      actAssign: 'Assign',
      actStart: 'Start service',
      actComplete: 'Complete',
      actDelay: 'Flag delay',
      actIncomplete: 'Flag incomplete',
      actLogIncident: 'Log incident',
      opNoConsentError: 'Starting service or moving the vehicle is blocked without recorded explicit driver consent (AC-ADD-04).',
      opAccessDeniedTitle: 'Service fulfillment access restricted',
      opAccessDeniedBody: 'The active simulated actor holds role "driver" and cannot manage service orders or configure a garage catalog (AC-ADD-04).',
      restoreOperatorBtn: 'Switch back to assigned operator (simulated)',

      // Facility catalog config modal
      catalogModalTitle: 'Garage service catalog (simulated)',
      catalogModalDesc: 'Enable services and adjust slot capacity, duration, or base price. Changes never alter confirmed quotes (V3-C04 / AC-ADD-02).',
      cfgEnabledLabel: 'Enabled at this garage',
      cfgPriceLabel: 'Base rate ARS',
      cfgDurationLabel: 'Duration (min)',
      cfgSlotsLabel: 'Concurrent slots (separate pool)',
      saveCatalogBtn: 'Save catalog (simulated)',

      // Incident modal
      incModalTitle: 'Complementary service incident (simulated)',
      incTypeLabel: 'Incident type',
      incType_service_delay: 'Service delay vs. vehicle departure time',
      incType_vehicle_damage_report: 'Vehicle damage or custody report',
      incType_incomplete_service: 'Incomplete service / non-delivery',
      incType_consent_missing_blocked: 'Blocked due to missing consent',
      incSummaryLabel: 'Details & containment action',
      incSummaryPlaceholder: 'Describe what happened, driver notification, and proposed resolution (no automatic refund).',
      saveIncidentBtn: 'Save incident (simulated)',

      // Metrics View
      metricsKicker: 'Add-ons pilot indicators · AC-ADD-07',
      metricsTitle: 'Synthetic pilot metrics',
      metricsSubtitle: 'Deterministic computation over local synthetic orders. Returns N/A on zero denominator; makes no market claims.',
      metricsDisclaimerTitle: '100% synthetic & simulated data (PF-D29 / AC-ADD-07)',
      metricsDisclaimerBody: 'These indicators validate pilot formulas (attach rate, incremental estimated ARS, on-time rate, incident rate) without representing live demand or collected revenue.',
      kpiAttachRate: 'Attach rate',
      kpiIncrementalArs: 'Incremental estimated ARS',
      kpiOnTimeRate: 'On-time completion rate',
      kpiIncidentRate: 'Service incident rate',
      kpiOrdersBreakdown: 'Distribution by service (V3)',
      extArchTitle: 'Extensible architecture prepared for V3.1 (not implemented)',
      extArchColService: 'Future service (PF-D29)',
      extArchColPool: 'Resource pool',
      extArchColConsent: 'Consent',
      extArchColPrereqs: 'Required controls before activation',

      // Simulation dialog & misc
      simDialogTitle: 'QA actor & scenario control (simulated)',
      simDialogDesc: 'Switch actor to verify operator scoping or reset the synthetic dataset.',
      actorObelisco: 'Assigned operator — Garage Obelisco Centro',
      actorRecoleta: 'Other garage operator — Garage Recoleta Centro',
      actorDriverBlocked: 'Driver (driver role — blocked from operator view)',
      applyBtn: 'Apply',
      resetDemoBtn: 'Reset demo data',
      cancelBtn: 'Cancel',
      closeBtn: 'Close',
      hoursUnit: 'h',
      minUnit: 'min',
      footerNote: 'V3 Add-ons (PF-D29) · Antigravity standalone module · Base SHA 5738e03 · Synthetic data · Mercado Pago disabled · Pending Codex integration.'
    }
  };

  function t(lang, key) {
    const dict = DICTIONARY[lang] || DICTIONARY.es;
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  }

  function formatArs(amount, lang) {
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return 'N/A';
    const locale = lang === 'en' ? 'en-US' : 'es-AR';
    return 'ARS ' + new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(Number(amount)));
  }

  function formatDuration(minutes, lang) {
    if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return 'N/A';
    const mins = Math.max(0, Math.round(Number(minutes)));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} ${t(lang, 'minUnit')}`;
    if (m === 0) return `${h} ${t(lang, 'hoursUnit')}`;
    return `${h}${t(lang, 'hoursUnit')} ${m}${t(lang, 'minUnit')}`;
  }

  function formatDateTimeBA(isoString, lang) {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-AR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: BA_TIMEZONE
    }).format(d);
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  return {
    BA_TIMEZONE: BA_TIMEZONE,
    DICTIONARY: DICTIONARY,
    t: t,
    formatArs: formatArs,
    formatDuration: formatDuration,
    formatDateTimeBA: formatDateTimeBA,
    escapeHtml: escapeHtml
  };
}));
