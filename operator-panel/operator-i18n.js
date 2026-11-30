/* =============================================================================
 * parkFinder — Sprint 3B · Operator Panel (Antigravity Independent Module)
 * operator-i18n.js — Bilingual ES/EN dictionary and Buenos Aires formatters
 * ============================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ParkFinderOperatorI18n = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BA_TIMEZONE = 'America/Argentina/Buenos_Aires';

  const DICTIONARY = {
    es: {
      appTitle: 'parkFinder · Panel de Operador (Sprint 3B)',
      conceptLeft: 'URBAN MINIMAL · V0.2 · PANEL DE OPERADOR (SPRINT 3B)',
      conceptRight: 'Operación académica · reservas SQL locales e identidad simulada',
      operatorTag: 'Operador',
      navOperations: 'Operación',
      navIncidents: 'Incidencias',
      navKpis: 'Indicadores',
      toggleTheme: 'Cambiar tema claro/oscuro',
      toggleLang: 'Cambiar idioma',
      openSimControl: 'Contexto de simulación QA',
      garageScopeBadge: 'Solo cochera asignada',
      simModeChip: 'Simulado local',
      heroKicker: 'Gestión operativa en cochera',
      heroTitle: 'Panel de reservas y admisión',
      heroSubtitle: 'Validá códigos de ingreso, registrá check-in y check-out reales y gestioná incidencias operativas.',
      searchPlaceholder: 'Código (ej. PF-2026-8K4M2P), patente o conductor',
      searchLabel: 'Buscar o validar reserva',
      validateBtn: 'Validar código',
      clearSearchBtn: 'Limpiar',
      quickCodesLabel: 'Atajos sintéticos QA:',
      quickCodeValid: 'Ingreso válido',
      quickCodeCheckout: 'En cochera',
      quickCodeOverstay: 'Sobreestadía',
      quickCodeForeign: 'Otra cochera',
      quickCodeCancelled: 'Cancelada',
      quickCodeExpired: 'Vencida',
      quickCodeInvalid: 'Inexistente',

      // Summary cards
      kpiArrivalsTitle: 'Ingresos previstos',
      kpiArrivalsSub: 'Confirmadas pendientes de ingreso',
      kpiOnSiteTitle: 'En cochera ahora',
      kpiOnSiteSub: 'Con check-in registrado',
      kpiDeparturesTitle: 'Salidas previstas',
      kpiDeparturesSub: 'Activas con salida programada',
      kpiIncidentsTitle: 'Incidencias abiertas',
      kpiIncidentsSub: 'Pendientes de resolución',
      overstayAlertChip: 'sobreestadía',
      criticalCapacityChip: 'capacidad crítica',

      // Schedule strip (arrivals & departures summary)
      scheduleTitle: 'Resumen de ingresos y salidas previstas',
      scheduleSubtitle: 'Ventana operativa de hoy en hora Buenos Aires (UTC-3) · Datos sintéticos',
      upcomingArrivalsHeading: 'Próximos ingresos',
      upcomingDeparturesHeading: 'Próximas salidas',
      noUpcomingArrivals: 'Sin ingresos pendientes para la ventana actual.',
      noUpcomingDepartures: 'Sin vehículos activos pendientes de salida.',
      referenceClockLabel: 'Hora de referencia QA (ART)',
      advanceClockBtn: '+30 min (simulado)',
      resetDemoBtn: 'Restablecer demo',

      // Sales pause alert
      salesPauseTitle: 'Incidencia crítica de capacidad física abierta',
      salesPauseDesc: 'Se recomienda suspender temporalmente nuevas ventas para esta cochera hasta conciliar el cupo físico y escalar a Platform Ops. (Aviso simulado; el bloqueo efectivo debe aplicarse en servidor).',
      salesPauseAction: 'Ver incidencias',

      // Validation result card
      validationHeading: 'Resultado de validación',
      verdictAllowCheckIn: 'Admisión válida · Lista para check-in',
      verdictReadyCheckOut: 'Vehículo en cochera · Lista para check-out',
      verdictRejected: 'Admisión rechazada',
      verdictCompleted: 'Reserva ya completada',
      validationSimNote: 'Validación simulada localmente. En integración final, el servidor verificará rol, asignación de cochera, vigencia e idempotencia.',
      closeValidation: 'Cerrar resultado',

      // Validation reason messages
      reason_OK_CHECKIN: 'Código vigente y perteneciente a esta cochera. Vehículo compatible con altura libre.',
      reason_OK_CHECKOUT: 'Vehículo con ingreso registrado. Podés registrar la salida real y cerrar la estadía.',
      reason_BOOKING_NOT_FOUND: 'No se encontró ninguna reserva con ese código.',
      reason_FOREIGN_FACILITY: 'La reserva pertenece a otra cochera. Acceso denegado por aislamiento de operador (AC-OP-01).',
      reason_BOOKING_CANCELLED: 'La reserva fue cancelada y no habilita ingreso.',
      reason_HOLD_EXPIRED: 'El hold temporal expiró antes de confirmarse. No admite ingreso.',
      reason_PENDING_PAYMENT: 'La reserva sigue en estado temporal (hold pendiente) y aún no fue confirmada.',
      reason_ALREADY_CHECKED_IN: 'El check-in ya fue registrado previamente. No se generó un evento duplicado.',
      reason_ALREADY_COMPLETED: 'Esta reserva ya registra check-out y se encuentra cerrada.',
      reason_NO_SHOW_RECORDED: 'La reserva fue marcada como no-show verificado y no admite ingreso automático.',
      reason_OUTSIDE_ADMISSION_WINDOW: 'El horario de llegada está fuera de la ventana de admisión permitida (requiere verificación manual o incidencia).',
      reason_VEHICLE_INCOMPATIBLE: 'La altura o tipo del vehículo excede las restricciones físicas de la cochera.',
      reason_UNAUTHORIZED_ROLE: 'Tu rol actual no tiene permisos de operador para consultar o modificar reservas de esta cochera.',
      reason_EMPTY_CODE: 'Ingresá un código de reserva (ej. PF-2026-8K4M2P) para validar.',

      // Status labels
      status_pending_payment: 'Pendiente (Hold)',
      status_confirmed: 'Confirmada',
      status_checked_in: 'En cochera',
      status_completed: 'Completada',
      status_cancelled: 'Cancelada',
      status_expired: 'Vencida',
      status_no_show: 'No-show',

      // Payment labels
      pay_pay_at_garage_pending: 'Pago en cochera · Pendiente',
      pay_pay_at_garage_settled_sim: 'Pago en cochera · Registrado (simulado)',
      pay_demo_simulated_approved: 'Pago simulado (demo) · Sin cobro real',
      pay_mercado_pago_disabled: 'Mercado Pago deshabilitado (PF-D30)',
      pay_cancelled: 'Pago cancelado / sin cobro',
      pay_refund_review: 'Revisión de devolución (simulada)',

      // Vehicle types
      veh_motorcycle: 'Moto',
      veh_car: 'Auto',
      veh_suv: 'SUV',
      veh_van: 'Utilitario / Van',

      // Filters & Table
      queueTitle: 'Reservas de la cochera',
      filterAll: 'Todas',
      filterConfirmed: 'Confirmadas',
      filterCheckedIn: 'En cochera',
      filterCompleted: 'Completadas',
      filterExceptions: 'Excepciones',
      paymentFilterAll: 'Todos los pagos',
      paymentFilterGarage: 'Pago en cochera',
      paymentFilterDemo: 'Pago simulado (demo)',
      colCode: 'Reserva',
      colDriverVehicle: 'Conductor y vehículo',
      colWindow: 'Ventana planificada (ART)',
      colBayPayment: 'Plaza y pago',
      colStatus: 'Estado operativo',
      colActions: 'Acciones',
      emptyQueue: 'No hay reservas que coincidan con el filtro seleccionado.',
      resetFiltersBtn: 'Quitar filtros',

      // Actions
      actCheckIn: 'Check-in',
      actCheckOut: 'Check-out',
      actIncident: 'Incidencia',
      actDetails: 'Detalle',
      actNoShow: 'No-show',
      bayLabel: 'Plaza',
      plannedLabel: 'Planificado',
      actualLabel: 'Real',
      overstayTag: 'Sobreestadía',
      graceElapsedTag: 'Tolerancia vencida (>15 min)',
      openIncidentTag: 'Incidencia abierta',

      // Check-in Dialog
      checkInDialogTitle: 'Registrar check-in (simulado)',
      checkInDialogDesc: 'Confirmá la llegada física del vehículo y verificá la disponibilidad real de la plaza asignada.',
      physicalSpaceQuestion: 'Disponibilidad física en playa',
      physicalSpaceYes: 'Plaza física disponible y verificada',
      physicalSpaceNo: 'Sin plaza física disponible (activar protocolo de incidencia AC-OP-04)',
      physicalSpaceWarning: 'No se permite confirmar el check-in si no hay plaza física. Registrá inmediatamente una incidencia de discrepancia de capacidad para escalar y proteger reservas.',
      goToCapacityIncidentBtn: 'Registrar incidencia por falta de plaza',
      assignedBayInput: 'Plaza física asignada',
      checkInTimeInput: 'Hora real de ingreso (ART · prueba)',
      operatorNoteInput: 'Observación operativa (opcional)',
      operatorNotePlaceholder: 'Ej. Ingreso normal por rampa principal, patente verificada.',
      confirmCheckInBtn: 'Confirmar check-in (simulado)',
      checkInSuccessToast: 'Check-in registrado (simulado) para',
      checkInIdempotentToast: 'Operación repetida ignorada (idempotencia simulada): la reserva ya estaba en cochera.',

      // Check-out Dialog
      checkOutDialogTitle: 'Registrar check-out (simulado)',
      checkOutDialogDesc: 'Cerrá la estadía registrando la hora efectiva de salida. La duración real se guarda por separado de la planificada.',
      checkOutTimeInput: 'Hora real de salida (ART · prueba)',
      plannedDurationLabel: 'Duración planificada',
      effectiveDurationLabel: 'Duración efectiva estimada',
      overstayDetectedTitle: 'Sobreestadía detectada',
      overstayDetectedBody: 'El vehículo superó el horario reservado. No se aplica extensión automática ni cobro sin consentimiento del conductor y revalidación del servidor.',
      overstayHandlingLabel: 'Tratamiento de sobreestadía (simulado)',
      overstayOptReview: 'Registrar diferencia para verificación en cochera',
      overstayOptGrace: 'Tolerancia operativa aplicada (demo)',
      overstayOptEscalate: 'Escalar conflicto de cupo a Soporte',
      payAtGarageCheckLabel: 'Marcar pago en cochera como registrado por el operador (simulado · no es cobro electrónico ni conciliación fiscal)',
      confirmCheckOutBtn: 'Confirmar check-out (simulado)',
      checkOutSuccessToast: 'Check-out cerrado (simulado) para',
      checkOutErrorBeforeIn: 'La hora de salida debe ser posterior a la hora de check-in.',

      // No-Show Dialog
      noShowDialogTitle: 'Registrar no-show verificado (simulado)',
      noShowDialogDesc: 'Solo tras cumplirse la tolerancia de 15 minutos y verificar ausencia física. Política propuesta (R06): sin cobros ni sanciones reales. No-show no se persiste en SQL; solo ingreso y egreso se escriben en SQL local.',
      noShowReasonLabel: 'Constancia de verificación',
      noShowReasonPlaceholder: 'Ej. Verificado en acceso y playa tras 20 min de tolerancia sin contacto del conductor.',
      confirmNoShowBtn: 'Confirmar no-show verificado (simulado)',
      noShowTooEarlyError: 'Todavía no transcurrió el período de tolerancia de 15 minutos desde el inicio reservado.',
      noShowSuccessToast: 'No-show verificado registrado (simulado) para',

      // Detail & Audit Dialog
      detailDialogTitle: 'Detalle operativo y auditoría',
      detailBookingSection: 'Resumen de reserva',
      detailTimingSection: 'Tiempos planificados vs. efectivos',
      detailPaymentSection: 'Estado financiero (trazabilidad V2/V3)',
      detailTimelineSection: 'Eventos operativos y auditoría',
      notRecordedYet: 'Sin registrar',
      notAvailable: 'N/A',
      simulatedTag: 'SIMULADO',
      syntheticTag: 'SINTÉTICO',

      // Incidents View
      incidentsTitle: 'Registro de incidencias operativas',
      incidentsSubtitle: 'Excepciones en cochera con trazabilidad, escalamiento y protocolo de discrepancia de capacidad (AC-OP-04).',
      newIncidentBtn: 'Nueva incidencia',
      incidentFilterAll: 'Todas',
      incidentFilterOpen: 'Abiertas / Escaladas',
      incidentFilterResolved: 'Resueltas',
      noIncidentsMsg: 'No hay incidencias registradas para este filtro.',
      incidentDialogTitle: 'Registrar incidencia operativa (simulado)',
      incTypeLabel: 'Tipo de incidencia',
      incType_no_physical_space: 'Reserva confirmada sin plaza física (AC-OP-04)',
      incType_garage_closed: 'Cochera cerrada / acceso bloqueado',
      incType_arrival_out_of_conditions: 'Llegada fuera de condiciones (vehículo/horario)',
      incType_overstay_conflict: 'Sobreestadía con conflicto de cupo',
      incType_payment_discrepancy: 'Discrepancia de pago en cochera',
      incType_other_operational: 'Otra incidencia operativa',
      incSeverityLabel: 'Severidad',
      sev_high: 'Alta (Crítica)',
      sev_medium: 'Media',
      sev_low: 'Baja',
      incBookingLabel: 'Código de reserva vinculado (opcional)',
      incOwnerLabel: 'Responsable de escalamiento (A04/A09)',
      incMitigationLabel: 'Acción inmediata tomada',
      mit_alternative_garage: 'Ofrecer cochera alternativa aprobada',
      mit_refund_review: 'Derivar a revisión de devolución (sin reembolso automático)',
      mit_pause_sales: 'Solicitar pausa de ventas y conciliar cupo físico',
      mit_bay_reassignment: 'Reasignar a plaza física compatible',
      mit_support_escalation: 'Escalar a Soporte / Platform Ops (SLA <15 min)',
      incSummaryLabel: 'Descripción de la incidencia',
      incSummaryPlaceholder: 'Describí qué ocurrió, verificación realizada y acciones de contención.',
      submitIncidentBtn: 'Guardar incidencia (simulado)',
      incStatus_open: 'Abierta',
      incStatus_escalated: 'Escalada',
      incStatus_resolved: 'Resuelta',
      escalateBtn: 'Escalar a Soporte',
      resolveBtn: 'Marcar resuelta',
      resolveDialogTitle: 'Resolver incidencia',
      resolveNoteLabel: 'Resolución y evidencia registrada',
      resolveNotePlaceholder: 'Ej. Conductor reubicado en Garage Recoleta Centro y cupo físico conciliado.',
      confirmResolveBtn: 'Confirmar resolución (simulado)',
      incidentCreatedToast: 'Incidencia registrada (simulada):',
      incidentUpdatedToast: 'Estado de incidencia actualizado (simulado).',
      protocolBannerAC04: 'Protocolo AC-OP-04: no confirmar plaza inexistente · verificar capacidad real · escalar a Soporte (<15 min) · ofrecer alternativa o revisión de devolución · recomendar pausa de ventas.',

      // KPIs View
      kpisTitle: 'Indicadores operacionales básicos',
      kpisSubtitle: 'Cálculo determinístico sobre eventos sintéticos locales. Distingue reservado vs. efectivo y estimado vs. cobrado (AC-OP-05 / A08).',
      kpisDisclaimerTitle: 'Alcance de medición: datos sintéticos y eventos simulados',
      kpisDisclaimerBody: 'Estos indicadores reflejan exclusivamente el estado del adaptador sintético local. No representan ocupación física real ni ingresos comerciales cobrados. Cuando un denominador es cero se informa N/A.',
      exportCsvBtn: 'Exportar CSV sintético',
      kpiCardFulfillment: 'Reservas atendidas',
      kpiCardMismatch: 'Discrepancia de capacidad',
      kpiCardBookedUtil: 'Ocupación reservada (Booked)',
      kpiCardActualUtil: 'Ocupación efectiva (Actual)',
      kpiCardAvgDuration: 'Duración planificada vs. efectiva',
      kpiCardResolution: 'Resolución mediana de incidencias',
      kpiCardNoShow: 'Tasa de no-show verificado',
      kpiCardFinancial: 'Resumen financiero trazable',
      kpiFinancialSubtitle: 'V3-M02 / PF-D30 · Estimado, pendiente en cochera, demo simulado y cobro externo estrictamente separados.',
      kpiTargetZero: 'Meta A08: 0%',
      kpiTargetUnder60: 'Meta A08: <60 min',
      kpiActualNeverInferred: 'bay-h efectivas · nunca inferido',
      finBookedEstimated: 'Estimado reservado (confirmadas/activas/completadas)',
      finPayAtGaragePending: 'Pendiente en cochera (no cobrado aún)',
      finPayAtGarageSimSettled: 'Registrado en cochera (simulado operador)',
      finDemoSimulated: 'Pago simulado interno (demo · sin cobro)',
      finExternalCollected: 'Cobrado externo verificado (Mercado Pago)',
      finMpDisabledNote: 'N/A — Mercado Pago diferido (PF-D30)',
      kpiTableTitle: 'Matriz de gobernanza de indicadores (A08)',
      kpiColMetric: 'Indicador',
      kpiColValue: 'Valor actual',
      kpiColFormula: 'Fórmula',
      kpiColMeta: 'Ventana · Fuente · Owner',
      kpiColTarget: 'Meta propuesta',
      csvExportedToast: 'CSV sintético descargado.',

      // Role / Auth Simulation Dialog & Access Denied
      simDialogTitle: 'Control de simulación QA (no es producto final)',
      simDialogDesc: 'Cambiá el actor simulado para verificar aislamiento por cochera y denegación de roles (AC-OP-01). En producción esto se aplica mediante Supabase Auth, RLS y RPC SECURITY DEFINER.',
      simActorLabel: 'Actor simulado activo',
      simActorObelisco: 'Operador asignado — Garage Obelisco Centro',
      simActorRecoleta: 'Operador de otra cochera — Garage Recoleta Centro',
      simActorDriver: 'Conductor (rol driver — sin permiso de operador)',
      simContractNote: 'Las transiciones, tiempos y eventos se almacenan solo en este navegador (localStorage aislado).',
      applySimBtn: 'Aplicar contexto simulado',
      accessDeniedTitle: 'Acceso restringido al panel de operador',
      accessDeniedBody: 'La sesión simulada actual posee rol "driver" y no está asignada como operador de ninguna cochera. Ninguna reserva ni indicador puede consultarse o modificarse (AC-OP-01).',
      switchBackOperatorBtn: 'Volver al operador asignado (simulado)',

      // Misc
      closeBtn: 'Cerrar',
      cancelBtn: 'Cancelar',
      hoursUnit: 'h',
      minutesUnit: 'min',
      spacesUnit: 'plazas',
      footerNote: 'Sprint 3B · Módulo Antigravity integrado localmente · Base V2 f03355a · Datos sintéticos · Mercado Pago deshabilitado · Pendiente de revisión conjunta con Codex.'
    },

    en: {
      appTitle: 'parkFinder · Operator Panel (Sprint 3B)',
      conceptLeft: 'URBAN MINIMAL · V0.2 · OPERATOR PANEL (SPRINT 3B)',
      conceptRight: 'Academic operations · local SQL bookings and simulated identity',
      operatorTag: 'Operator',
      navOperations: 'Operations',
      navIncidents: 'Incidents',
      navKpis: 'KPIs',
      toggleTheme: 'Toggle light/dark theme',
      toggleLang: 'Switch language',
      openSimControl: 'QA simulation context',
      garageScopeBadge: 'Assigned garage only',
      simModeChip: 'Local simulation',
      heroKicker: 'On-site garage operations',
      heroTitle: 'Bookings & admission desk',
      heroSubtitle: 'Validate booking codes, record actual check-in and check-out times, and log operational incidents.',
      searchPlaceholder: 'Code (e.g. PF-2026-8K4M2P), plate, or driver',
      searchLabel: 'Search or validate booking',
      validateBtn: 'Validate code',
      clearSearchBtn: 'Clear',
      quickCodesLabel: 'QA synthetic shortcuts:',
      quickCodeValid: 'Valid arrival',
      quickCodeCheckout: 'Checked in',
      quickCodeOverstay: 'Overstay',
      quickCodeForeign: 'Other garage',
      quickCodeCancelled: 'Cancelled',
      quickCodeExpired: 'Expired',
      quickCodeInvalid: 'Not found',

      // Summary cards
      kpiArrivalsTitle: 'Expected arrivals',
      kpiArrivalsSub: 'Confirmed bookings awaiting entry',
      kpiOnSiteTitle: 'Vehicles on site',
      kpiOnSiteSub: 'Currently checked in',
      kpiDeparturesTitle: 'Expected departures',
      kpiDeparturesSub: 'Active stays due to depart',
      kpiIncidentsTitle: 'Open incidents',
      kpiIncidentsSub: 'Pending resolution',
      overstayAlertChip: 'overstay',
      criticalCapacityChip: 'critical capacity',

      // Schedule strip
      scheduleTitle: 'Expected arrivals & departures summary',
      scheduleSubtitle: 'Today operational window in Buenos Aires time (UTC-3) · Synthetic data',
      upcomingArrivalsHeading: 'Upcoming arrivals',
      upcomingDeparturesHeading: 'Upcoming departures',
      noUpcomingArrivals: 'No pending arrivals in the current window.',
      noUpcomingDepartures: 'No active vehicles awaiting check-out.',
      referenceClockLabel: 'QA reference clock (ART)',
      advanceClockBtn: '+30 min (simulated)',
      resetDemoBtn: 'Reset demo',

      // Sales pause alert
      salesPauseTitle: 'Critical physical capacity incident open',
      salesPauseDesc: 'Temporarily pausing new sales for this garage is recommended until physical inventory is reconciled and escalated to Platform Ops. (Simulated notice; effective lock must run server-side).',
      salesPauseAction: 'View incidents',

      // Validation result card
      validationHeading: 'Validation result',
      verdictAllowCheckIn: 'Valid admission · Ready for check-in',
      verdictReadyCheckOut: 'Vehicle on site · Ready for check-out',
      verdictRejected: 'Admission rejected',
      verdictCompleted: 'Booking already completed',
      validationSimNote: 'Locally simulated validation. In final integration, the server verifies role, garage assignment, validity, and idempotency.',
      closeValidation: 'Dismiss result',

      // Validation reason messages
      reason_OK_CHECKIN: 'Valid code assigned to this garage. Vehicle is compatible with clearance height.',
      reason_OK_CHECKOUT: 'Vehicle check-in is recorded. You can record the actual departure time and close the stay.',
      reason_BOOKING_NOT_FOUND: 'No booking found matching that code.',
      reason_FOREIGN_FACILITY: 'This booking belongs to a different garage. Access denied by operator scope isolation (AC-OP-01).',
      reason_BOOKING_CANCELLED: 'This booking was cancelled and cannot be admitted.',
      reason_HOLD_EXPIRED: 'The temporary hold expired before confirmation. Admission denied.',
      reason_PENDING_PAYMENT: 'This booking is still an unconfirmed temporary hold.',
      reason_ALREADY_CHECKED_IN: 'Check-in was already recorded. No duplicate event was created.',
      reason_ALREADY_COMPLETED: 'This booking already has a recorded check-out and is closed.',
      reason_NO_SHOW_RECORDED: 'This booking was marked as a verified no-show and cannot auto-admit.',
      reason_OUTSIDE_ADMISSION_WINDOW: 'Arrival time is outside the allowed admission window (requires manual review or incident log).',
      reason_VEHICLE_INCOMPATIBLE: 'Vehicle height or type exceeds the physical restrictions of this garage.',
      reason_UNAUTHORIZED_ROLE: 'Your current role lacks operator permissions to view or modify bookings for this garage.',
      reason_EMPTY_CODE: 'Enter a booking code (e.g. PF-2026-8K4M2P) to validate.',

      // Status labels
      status_pending_payment: 'Pending Hold',
      status_confirmed: 'Confirmed',
      status_checked_in: 'Checked in',
      status_completed: 'Completed',
      status_cancelled: 'Cancelled',
      status_expired: 'Expired',
      status_no_show: 'No-show',

      // Payment labels
      pay_pay_at_garage_pending: 'Pay at garage · Pending',
      pay_pay_at_garage_settled_sim: 'Pay at garage · Recorded (simulated)',
      pay_demo_simulated_approved: 'Simulated payment (demo) · No real charge',
      pay_mercado_pago_disabled: 'Mercado Pago disabled (PF-D30)',
      pay_cancelled: 'Payment cancelled / no charge',
      pay_refund_review: 'Refund review requested (simulated)',

      // Vehicle types
      veh_motorcycle: 'Motorcycle',
      veh_car: 'Car',
      veh_suv: 'SUV',
      veh_van: 'Van',

      // Filters & Table
      queueTitle: 'Garage bookings',
      filterAll: 'All',
      filterConfirmed: 'Confirmed',
      filterCheckedIn: 'Checked in',
      filterCompleted: 'Completed',
      filterExceptions: 'Exceptions',
      paymentFilterAll: 'All payments',
      paymentFilterGarage: 'Pay at garage',
      paymentFilterDemo: 'Simulated (demo)',
      colCode: 'Booking',
      colDriverVehicle: 'Driver & vehicle',
      colWindow: 'Planned window (ART)',
      colBayPayment: 'Bay & payment',
      colStatus: 'Operational status',
      colActions: 'Actions',
      emptyQueue: 'No bookings match the selected filters.',
      resetFiltersBtn: 'Clear filters',

      // Actions
      actCheckIn: 'Check-in',
      actCheckOut: 'Check-out',
      actIncident: 'Incident',
      actDetails: 'Details',
      actNoShow: 'No-show',
      bayLabel: 'Bay',
      plannedLabel: 'Planned',
      actualLabel: 'Actual',
      overstayTag: 'Overstay',
      graceElapsedTag: 'Grace elapsed (>15 min)',
      openIncidentTag: 'Open incident',

      // Check-in Dialog
      checkInDialogTitle: 'Record check-in (simulated)',
      checkInDialogDesc: 'Confirm physical arrival of the vehicle and verify actual bay availability.',
      physicalSpaceQuestion: 'Physical bay availability',
      physicalSpaceYes: 'Physical space available and verified',
      physicalSpaceNo: 'No physical space available (trigger AC-OP-04 incident protocol)',
      physicalSpaceWarning: 'Check-in cannot be confirmed without an available physical bay. Log a capacity mismatch incident immediately to escalate and protect bookings.',
      goToCapacityIncidentBtn: 'Log capacity mismatch incident',
      assignedBayInput: 'Assigned physical bay',
      checkInTimeInput: 'Actual check-in time (ART · test)',
      operatorNoteInput: 'Operational note (optional)',
      operatorNotePlaceholder: 'e.g. Normal arrival via main ramp, plate verified.',
      confirmCheckInBtn: 'Confirm check-in (simulated)',
      checkInSuccessToast: 'Check-in recorded (simulated) for',
      checkInIdempotentToast: 'Duplicate request ignored (simulated idempotency): booking already checked in.',

      // Check-out Dialog
      checkOutDialogTitle: 'Record check-out (simulated)',
      checkOutDialogDesc: 'Close the stay by recording actual departure time. Effective duration is stored separately from planned time.',
      checkOutTimeInput: 'Actual check-out time (ART · test)',
      plannedDurationLabel: 'Planned duration',
      effectiveDurationLabel: 'Effective duration',
      overstayDetectedTitle: 'Overstay detected',
      overstayDetectedBody: 'Vehicle exceeded the reserved departure time. No automatic extension or charge is applied without driver consent and server revalidation.',
      overstayHandlingLabel: 'Overstay handling (simulated)',
      overstayOptReview: 'Log difference for on-site verification',
      overstayOptGrace: 'Operational grace applied (demo)',
      overstayOptEscalate: 'Escalate capacity conflict to Support',
      payAtGarageCheckLabel: 'Mark pay-at-garage as recorded by operator (simulated · not an electronic payment or fiscal receipt)',
      confirmCheckOutBtn: 'Confirm check-out (simulated)',
      checkOutSuccessToast: 'Check-out completed (simulated) for',
      checkOutErrorBeforeIn: 'Check-out time must be later than the check-in time.',

      // No-Show Dialog
      noShowDialogTitle: 'Record verified no-show (simulated)',
      noShowDialogDesc: 'Only after the 15-minute grace period has elapsed and physical absence is verified. Proposed policy (R06): no real penalties or charges. No-show is not persisted in SQL; only admission and exit are written to local SQL.',
      noShowReasonLabel: 'Verification record',
      noShowReasonPlaceholder: 'e.g. Checked entrance and bay after 20 min grace with no driver contact.',
      confirmNoShowBtn: 'Confirm verified no-show (simulated)',
      noShowTooEarlyError: 'The 15-minute grace period from reserved start has not elapsed yet.',
      noShowSuccessToast: 'Verified no-show recorded (simulated) for',

      // Detail & Audit Dialog
      detailDialogTitle: 'Operational details & audit trail',
      detailBookingSection: 'Booking summary',
      detailTimingSection: 'Planned vs. actual timing',
      detailPaymentSection: 'Financial status (V2/V3 traceability)',
      detailTimelineSection: 'Operational events & audit',
      notRecordedYet: 'Not recorded',
      notAvailable: 'N/A',
      simulatedTag: 'SIMULATED',
      syntheticTag: 'SYNTHETIC',

      // Incidents View
      incidentsTitle: 'Operational incident log',
      incidentsSubtitle: 'Garage exceptions with audit trail, escalation, and capacity mismatch protocol (AC-OP-04).',
      newIncidentBtn: 'Log incident',
      incidentFilterAll: 'All',
      incidentFilterOpen: 'Open / Escalated',
      incidentFilterResolved: 'Resolved',
      noIncidentsMsg: 'No incidents match this filter.',
      incidentDialogTitle: 'Log operational incident (simulated)',
      incTypeLabel: 'Incident type',
      incType_no_physical_space: 'Confirmed booking without physical space (AC-OP-04)',
      incType_garage_closed: 'Garage closed / blocked access',
      incType_arrival_out_of_conditions: 'Arrival outside conditions (vehicle/hours)',
      incType_overstay_conflict: 'Overstay causing capacity conflict',
      incType_payment_discrepancy: 'Pay-at-garage discrepancy',
      incType_other_operational: 'Other operational incident',
      incSeverityLabel: 'Severity',
      sev_high: 'High (Critical)',
      sev_medium: 'Medium',
      sev_low: 'Low',
      incBookingLabel: 'Linked booking code (optional)',
      incOwnerLabel: 'Escalation owner (A04/A09)',
      incMitigationLabel: 'Immediate mitigation action',
      mit_alternative_garage: 'Offer approved alternative garage',
      mit_refund_review: 'Route to refund review (no automatic refund)',
      mit_pause_sales: 'Recommend sales pause & reconcile physical inventory',
      mit_bay_reassignment: 'Reassign to compatible physical bay',
      mit_support_escalation: 'Escalate to Support / Platform Ops (<15 min SLA)',
      incSummaryLabel: 'Incident description',
      incSummaryPlaceholder: 'Describe what happened, physical verification performed, and containment actions.',
      submitIncidentBtn: 'Save incident (simulated)',
      incStatus_open: 'Open',
      incStatus_escalated: 'Escalated',
      incStatus_resolved: 'Resolved',
      escalateBtn: 'Escalate to Support',
      resolveBtn: 'Mark resolved',
      resolveDialogTitle: 'Resolve incident',
      resolveNoteLabel: 'Resolution & recorded evidence',
      resolveNotePlaceholder: 'e.g. Driver relocated to Garage Recoleta Centro and physical inventory reconciled.',
      confirmResolveBtn: 'Confirm resolution (simulated)',
      incidentCreatedToast: 'Incident logged (simulated):',
      incidentUpdatedToast: 'Incident status updated (simulated).',
      protocolBannerAC04: 'AC-OP-04 Protocol: never confirm a non-existent bay · verify actual capacity · escalate to Support (<15 min) · offer alternative or refund review · recommend sales pause.',

      // KPIs View
      kpisTitle: 'Basic operational indicators',
      kpisSubtitle: 'Deterministic computation over local synthetic events. Separates booked vs. actual and estimated vs. collected (AC-OP-05 / A08).',
      kpisDisclaimerTitle: 'Measurement scope: synthetic data & simulated events',
      kpisDisclaimerBody: 'These indicators reflect only the local synthetic adapter state. They do not represent live physical occupancy or collected commercial revenue. Zero denominators always display N/A.',
      exportCsvBtn: 'Export synthetic CSV',
      kpiCardFulfillment: 'Bookings fulfilled',
      kpiCardMismatch: 'Inventory mismatch',
      kpiCardBookedUtil: 'Booked utilization',
      kpiCardActualUtil: 'Actual utilization',
      kpiCardAvgDuration: 'Planned vs. actual duration',
      kpiCardResolution: 'Median incident resolution',
      kpiCardNoShow: 'Verified no-show rate',
      kpiCardFinancial: 'Traceable financial summary',
      kpiFinancialSubtitle: 'V3-M02 / PF-D30 · Estimated, pay-at-garage pending, internal demo, and external collected strictly separated.',
      kpiTargetZero: 'A08 Target: 0%',
      kpiTargetUnder60: 'A08 Target: <60 min',
      kpiActualNeverInferred: 'actual bay-h · never inferred',
      finBookedEstimated: 'Booked estimated (confirmed/active/completed)',
      finPayAtGaragePending: 'Pay at garage pending (uncollected)',
      finPayAtGarageSimSettled: 'Pay at garage recorded (operator simulated)',
      finDemoSimulated: 'Internal simulated payment (demo · no charge)',
      finExternalCollected: 'Verified external collected (Mercado Pago)',
      finMpDisabledNote: 'N/A — Mercado Pago deferred (PF-D30)',
      kpiTableTitle: 'Indicator governance matrix (A08)',
      kpiColMetric: 'Indicator',
      kpiColValue: 'Current value',
      kpiColFormula: 'Formula',
      kpiColMeta: 'Window · Source · Owner',
      kpiColTarget: 'Proposed target',
      csvExportedToast: 'Synthetic CSV downloaded.',

      // Role / Auth Simulation Dialog & Access Denied
      simDialogTitle: 'QA simulation control (not product UI)',
      simDialogDesc: 'Switch simulated actor to test garage scope isolation and role denial (AC-OP-01). In production this is enforced via Supabase Auth, RLS, and SECURITY DEFINER RPCs.',
      simActorLabel: 'Active simulated actor',
      simActorObelisco: 'Assigned operator — Garage Obelisco Centro',
      simActorRecoleta: 'Other garage operator — Garage Recoleta Centro',
      simActorDriver: 'Driver (driver role — no operator permission)',
      simContractNote: 'Transitions, timestamps, and events are stored only in this browser (isolated localStorage).',
      applySimBtn: 'Apply simulated context',
      accessDeniedTitle: 'Operator panel access restricted',
      accessDeniedBody: 'The active simulated session holds role "driver" and is not assigned as an operator for any garage. Bookings and indicators cannot be viewed or modified (AC-OP-01).',
      switchBackOperatorBtn: 'Switch back to assigned operator (simulated)',

      // Misc
      closeBtn: 'Close',
      cancelBtn: 'Cancel',
      hoursUnit: 'h',
      minutesUnit: 'min',
      spacesUnit: 'spaces',
      footerNote: 'Sprint 3B · Antigravity standalone module · Base SHA 5738e03 · Synthetic data · Mercado Pago disabled · Pending joint review with Codex.'
    }
  };

  function t(lang, key) {
    const dict = DICTIONARY[lang] || DICTIONARY.es;
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  }

  function formatArs(amount, lang) {
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
      return 'N/A';
    }
    const locale = lang === 'en' ? 'en-US' : 'es-AR';
    return 'ARS ' + new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(Number(amount)));
  }

  function formatTimeBA(isoString, lang) {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: BA_TIMEZONE
    }).format(d);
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

  function toBaInputDateTime(isoString) {
    // Converts ISO timestamp to YYYY-MM-DDTHH:mm in America/Argentina/Buenos_Aires (UTC-3, no DST)
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    const baMs = d.getTime() - 3 * 60 * 60 * 1000;
    const ba = new Date(baMs);
    const pad = (n) => String(n).padStart(2, '0');
    return `${ba.getUTCFullYear()}-${pad(ba.getUTCMonth() + 1)}-${pad(ba.getUTCDate())}T${pad(ba.getUTCHours())}:${pad(ba.getUTCMinutes())}`;
  }

  function fromBaInputDateTime(localStr) {
    // Interprets YYYY-MM-DDTHH:mm as ART (UTC-3) and returns ISO-8601 string with -03:00 offset
    if (!localStr || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localStr)) return null;
    return `${localStr}:00-03:00`;
  }

  function formatDuration(minutes, lang) {
    if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) {
      return 'N/A';
    }
    const mins = Math.max(0, Math.round(Number(minutes)));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} ${t(lang, 'minutesUnit')}`;
    if (m === 0) return `${h} ${t(lang, 'hoursUnit')}`;
    return `${h}${t(lang, 'hoursUnit')} ${m}${t(lang, 'minutesUnit')}`;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  return {
    BA_TIMEZONE: BA_TIMEZONE,
    DICTIONARY: DICTIONARY,
    t: t,
    formatArs: formatArs,
    formatTimeBA: formatTimeBA,
    formatDateTimeBA: formatDateTimeBA,
    toBaInputDateTime: toBaInputDateTime,
    fromBaInputDateTime: fromBaInputDateTime,
    formatDuration: formatDuration,
    escapeHtml: escapeHtml
  };
}));
