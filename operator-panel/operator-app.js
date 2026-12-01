if (!window.ParkFinderRuntime || window.ParkFinderRuntime.isAcademic) {
/* =============================================================================
 * parkFinder — Sprint 3B · Operator Panel (Antigravity Independent Module)
 * operator-app.js — Interactive UI Controller (Urban Minimal v0.2)
 * ============================================================================= */
(function () {
  'use strict';

  const I18n = window.ParkFinderOperatorI18n;
  const Domain = window.ParkFinderOperatorDomain;
  const AdapterFactory = window.ParkFinderOperatorAdapter;

  const PREF_LANG_KEY = 'parkfinder_v3_op_lang';
  const PREF_THEME_KEY = 'parkfinder_v3_op_theme';

  const adapter = window.ParkFinderCustomOperatorAdapter || AdapterFactory.createSyntheticOperatorAdapter();

  const ui = {
    lang: readPref(PREF_LANG_KEY, 'es'),
    dark: readPref(PREF_THEME_KEY, 'light') === 'dark',
    tab: 'operations', // 'operations' | 'incidents' | 'kpis'
    statusFilter: 'all',
    paymentFilter: 'all',
    incidentFilter: 'all',
    searchQuery: '',
    validationResult: null,
    context: null,
    bookings: [],
    allFacilityBookings: [],
    incidents: [],
    kpis: null,
    lastFocus: null,
    toastTimer: null
  };

  function readPref(key, fallback) {
    try {
      const v = window.localStorage.getItem(key);
      return v || fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writePref(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_err) {
      // ignore storage errors
    }
  }

  function t(key) {
    return I18n.t(ui.lang, key);
  }

  function esc(val) {
    return I18n.escapeHtml(val);
  }

  function ic(name, extraClass) {
    const cls = extraClass ? `icon ${extraClass}` : 'icon';
    return `<svg class="${cls}" aria-hidden="true" viewBox="0 0 24 24"><use href="#${name}"/></svg>`;
  }

  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 4200);
  }

  function paymentLabel(booking) {
    if (booking.paymentMethod === 'pay_at_garage') {
      if (booking.paymentStatus === 'operator_recorded_simulated') return t('pay_pay_at_garage_settled_sim');
      if (booking.paymentStatus === 'cancelled') return t('pay_cancelled');
      return t('pay_pay_at_garage_pending');
    }
    if (booking.paymentMethod === 'demo_simulated') {
      return t('pay_demo_simulated_approved');
    }
    return t('pay_mercado_pago_disabled');
  }

  function statusBadge(status) {
    const label = t('status_' + status);
    return `<span class="badge badge-${esc(status)}">${esc(label)}</span>`;
  }

  function severityBadge(severity) {
    const map = { high: 'badge-danger', medium: 'badge-warn', low: 'badge-confirmed' };
    return `<span class="badge ${map[severity] || 'badge-completed'}">${esc(t('sev_' + severity))}</span>`;
  }

  function incidentStatusBadge(status) {
    const map = { open: 'badge-warn', escalated: 'badge-danger', resolved: 'badge-confirmed' };
    return `<span class="badge ${map[status] || 'badge-completed'}">${esc(t('incStatus_' + status))}</span>`;
  }

  async function refreshData() {
    ui.context = await adapter.getOperatorContext();
    const facilityId = ui.context && ui.context.facility ? ui.context.facility.id : null;

    if (!facilityId || !Domain.isOperatorAuthorizedForFacility(ui.context.actor, facilityId)) {
      ui.bookings = [];
      ui.allFacilityBookings = [];
      ui.incidents = [];
      ui.kpis = null;
      render();
      return;
    }

    const [allRes, filteredRes, incRes, kpiRes] = await Promise.all([
      adapter.listGarageBookings(facilityId, {}),
      adapter.listGarageBookings(facilityId, {
        statusGroup: ui.statusFilter,
        paymentMethod: ui.paymentFilter,
        query: ui.searchQuery
      }),
      adapter.listIncidents(facilityId),
      adapter.getOperationalKpis(facilityId)
    ]);

    ui.allFacilityBookings = allRes.ok ? allRes.bookings : [];
    ui.bookings = filteredRes.ok ? filteredRes.bookings : [];
    ui.incidents = incRes.ok ? incRes.incidents : [];
    ui.kpis = kpiRes.ok ? kpiRes.kpis : null;
    render();
  }

  // ===========================================================================
  // Render Shell
  // ===========================================================================

  function renderHeader() {
    const ctx = ui.context;
    const fac = ctx && ctx.facility;
    const openInc = ui.kpis ? ui.kpis.counts.openIncidents : 0;
    const hasCapAlert = ui.kpis && ui.kpis.salesPauseRecommended;

    return `
      <div class="concept-bar">
        <strong>${esc(t('conceptLeft'))}</strong>
        <span>${esc(t('conceptRight'))}</span>
      </div>
      <header class="app-header">
        <div class="header-left">
          <div class="brand" aria-label="parkFinder">
            <span class="brand-logo"><svg aria-hidden="true" viewBox="0 0 32 32"><use href="#brandicon"/></svg></span>
            <span>park<em>Finder</em></span>
          </div>
          <span class="role-pill">${esc(t('operatorTag'))}</span>
        </div>

        <nav class="main-nav" aria-label="Navegación operador">
          <button type="button" data-action="nav" data-tab="operations" class="${ui.tab === 'operations' ? 'active' : ''}" aria-current="${ui.tab === 'operations' ? 'page' : 'false'}">
            ${ic('ic-clipboard', 'icon-sm')} ${esc(t('navOperations'))}
          </button>
          <button type="button" data-action="nav" data-tab="incidents" class="${ui.tab === 'incidents' ? 'active' : ''}" aria-current="${ui.tab === 'incidents' ? 'page' : 'false'}">
            ${ic('ic-alert', 'icon-sm')} ${esc(t('navIncidents'))}
            <span class="nav-count ${hasCapAlert ? 'alert-count' : ''}">${openInc}</span>
          </button>
          <button type="button" data-action="nav" data-tab="kpis" class="${ui.tab === 'kpis' ? 'active' : ''}" aria-current="${ui.tab === 'kpis' ? 'page' : 'false'}">
            ${ic('ic-chart', 'icon-sm')} ${esc(t('navKpis'))}
          </button>
        </nav>

        <div class="header-right">
          <button type="button" class="garage-chip" id="btn-sim-context" data-action="open-sim" title="${esc(t('openSimControl'))}">
            ${ic('ic-shield', 'icon-sm')}
            <span class="chip-text">${fac ? esc(fac.name) : esc(ctx && ctx.actor ? ctx.actor.fullName : '')}</span>
          </button>
          <button type="button" class="icon-btn" id="btn-theme" data-action="toggle-theme" aria-label="${esc(t('toggleTheme'))}" title="${esc(t('toggleTheme'))}">
            ${ic(ui.dark ? 'ic-sun' : 'ic-moon')}
          </button>
          <button type="button" class="icon-btn lang-btn" id="btn-lang" data-action="toggle-lang" aria-label="${esc(t('toggleLang'))}" title="${esc(t('toggleLang'))}">
            ${ui.lang.toUpperCase()}
          </button>
        </div>
      </header>
    `;
  }

  function renderBottomNav() {
    const openInc = ui.kpis ? ui.kpis.counts.openIncidents : 0;
    return `
      <nav class="bottom-nav" aria-label="${ui.lang === 'en' ? 'Mobile navigation' : 'Navegación móvil'}">
        <button type="button" data-action="nav" data-tab="operations" class="${ui.tab === 'operations' ? 'active' : ''}">
          ${ic('ic-clipboard')}
          <span>${esc(t('navOperations'))}</span>
        </button>
        <button type="button" data-action="nav" data-tab="incidents" class="${ui.tab === 'incidents' ? 'active' : ''}">
          ${ic('ic-alert')}
          <span>${esc(t('navIncidents'))}${openInc ? ` (${openInc})` : ''}</span>
        </button>
        <button type="button" data-action="nav" data-tab="kpis" class="${ui.tab === 'kpis' ? 'active' : ''}">
          ${ic('ic-chart')}
          <span>${esc(t('navKpis'))}</span>
        </button>
        <button type="button" data-action="open-sim">
          ${ic('ic-sliders')}
          <span>QA Sim</span>
        </button>
      </nav>
    `;
  }

  function renderAccessDenied() {
    return `
      <main class="shell">
        <section class="panel denied-panel" role="alert">
          <div class="denied-icon">${ic('ic-shield')}</div>
          <h1>${esc(t('accessDeniedTitle'))}</h1>
          <p class="muted" style="margin:12px 0 20px">${esc(t('accessDeniedBody'))}</p>
          <button type="button" class="btn-primary" id="btn-restore-operator" data-action="restore-operator">
            ${esc(t('switchBackOperatorBtn'))}
          </button>
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // Operations View
  // ===========================================================================

  function renderValidationCard() {
    const res = ui.validationResult;
    if (!res) return '';

    const verdictTitle = res.verdict === 'allow_checkin'
      ? t('verdictAllowCheckIn')
      : res.verdict === 'ready_checkout'
        ? t('verdictReadyCheckOut')
        : res.verdict === 'completed'
          ? t('verdictCompleted')
          : t('verdictRejected');

    const reasonText = t('reason_' + res.code);
    const b = res.booking;
    const badgeCls = res.verdict === 'allow_checkin'
      ? 'badge-confirmed'
      : res.verdict === 'ready_checkout'
        ? 'badge-checked_in'
        : res.verdict === 'completed'
          ? 'badge-completed'
          : 'badge-danger';

    let detailsGrid = '';
    if (b && !b.redacted) {
      const plannedMin = Domain.diffMinutes(b.startsAt, b.endsAt);
      detailsGrid = `
        <div class="validation-grid">
          <div class="validation-field">
            <span class="label">${esc(t('colCode'))}</span>
            <strong class="mono">${esc(b.bookingCode)}</strong>
            <span class="micro muted">${esc(b.driverName)}</span>
          </div>
          <div class="validation-field">
            <span class="label">${esc(t('colDriverVehicle'))}</span>
            <strong>${esc(t('veh_' + b.vehicle.type))} · ${esc(b.vehicle.plate)}</strong>
            <span class="micro muted">${esc(b.vehicle.makeModel)} · ${b.vehicle.heightM} m</span>
          </div>
          <div class="validation-field">
            <span class="label">${esc(t('colWindow'))}</span>
            <strong class="tabular">${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)} (${I18n.formatDuration(plannedMin, ui.lang)})</strong>
            <span class="micro muted">${esc(t('bayLabel'))} ${esc(b.bayLabel)}${b.checkedInAt ? ` · In ${I18n.formatTimeBA(b.checkedInAt, ui.lang)}` : ''}</span>
          </div>
          <div class="validation-field">
            <span class="label">${esc(t('colBayPayment'))}</span>
            <strong class="tabular">${I18n.formatArs(b.totalAmount, ui.lang)}</strong>
            <span class="micro muted">${esc(paymentLabel(b))}</span>
          </div>
        </div>
      `;
    }

    return `
      <section class="validation-card verdict-${esc(res.verdict)}" id="validation-result" role="status" aria-live="polite">
        <div class="validation-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px">
              <span class="badge ${badgeCls}">${esc(verdictTitle)}</span>
              <span class="badge badge-sim mono">${esc(res.code)}</span>
              <span class="badge badge-sim">${esc(t('simulatedTag'))}</span>
            </div>
            <p class="small">${esc(reasonText)}</p>
          </div>
          <button type="button" class="icon-btn" data-action="dismiss-validation" aria-label="${esc(t('closeValidation'))}">
            ${ic('ic-x', 'icon-sm')}
          </button>
        </div>
        ${detailsGrid}
        <div class="validation-foot">
          <span class="micro muted">${esc(t('validationSimNote'))}</span>
          <div class="validation-btns">
            ${res.canCheckIn && b ? `<button type="button" class="btn-primary btn-sm" id="val-btn-checkin" data-action="open-checkin" data-id="${esc(b.id)}">${ic('ic-login', 'icon-sm')} ${esc(t('actCheckIn'))}</button>` : ''}
            ${res.canCheckOut && b ? `<button type="button" class="btn-primary btn-sm" id="val-btn-checkout" data-action="open-checkout" data-id="${esc(b.id)}">${ic('ic-logout', 'icon-sm')} ${esc(t('actCheckOut'))}</button>` : ''}
            ${b && !b.redacted ? `<button type="button" class="btn-outline btn-sm" data-action="open-incident" data-code="${esc(b.bookingCode)}">${ic('ic-alert', 'icon-sm')} ${esc(t('actIncident'))}</button>` : ''}
            ${b && !b.redacted ? `<button type="button" class="btn-link btn-sm" data-action="open-detail" data-id="${esc(b.id)}">${esc(t('actDetails'))}</button>` : ''}
          </div>
        </div>
      </section>
    `;
  }

  function renderScheduleSummary() {
    const arrivals = ui.allFacilityBookings
      .filter((b) => b.status === 'confirmed')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4);

    const departures = ui.allFacilityBookings
      .filter((b) => b.status === 'checked_in')
      .sort((a, b) => a.endsAt.localeCompare(b.endsAt))
      .slice(0, 4);

    return `
      <section class="panel" aria-labelledby="schedule-heading">
        <div class="page-head" style="margin-bottom:4px">
          <div>
            <h2 id="schedule-heading">${esc(t('scheduleTitle'))}</h2>
            <p class="small muted">${esc(t('scheduleSubtitle'))}</p>
          </div>
          <div class="page-head-meta">
            <span class="clock-box tabular">
              ${ic('ic-clock', 'icon-sm')}
              <span class="muted small">${esc(t('referenceClockLabel'))}:</span>
              <strong id="ref-clock-val">${I18n.formatTimeBA(ui.context.referenceNowIso, ui.lang)}</strong>
            </span>
            <button type="button" class="btn-outline btn-sm" id="btn-advance-clock" data-action="advance-clock">${esc(t('advanceClockBtn'))}</button>
            <button type="button" class="btn-outline btn-sm" id="btn-reset-demo" data-action="reset-demo">${esc(t('resetDemoBtn'))}</button>
          </div>
        </div>

        <div class="schedule-grid">
          <div class="schedule-col">
            <div class="schedule-col-head">
              <h3>${esc(t('upcomingArrivalsHeading'))}</h3>
              <span class="badge badge-confirmed tabular">${arrivals.length}</span>
            </div>
            <div class="schedule-list">
              ${arrivals.length ? arrivals.map((b) => `
                <div class="schedule-item">
                  <div class="schedule-item-info">
                    <div class="schedule-item-top">
                      <strong class="mono small">${esc(b.bookingCode)}</strong>
                      <span class="small tabular">${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)}</span>
                      ${b.graceElapsed ? `<span class="badge badge-warn">${esc(t('graceElapsedTag'))}</span>` : ''}
                    </div>
                    <p class="micro muted">${esc(b.vehicle.plate)} · ${esc(t('bayLabel'))} ${esc(b.bayLabel)} · ${esc(paymentLabel(b))}</p>
                  </div>
                  <button type="button" class="btn-primary btn-sm" data-action="open-checkin" data-id="${esc(b.id)}">${esc(t('actCheckIn'))}</button>
                </div>
              `).join('') : `<p class="small muted">${esc(t('noUpcomingArrivals'))}</p>`}
            </div>
          </div>

          <div class="schedule-col">
            <div class="schedule-col-head">
              <h3>${esc(t('upcomingDeparturesHeading'))}</h3>
              <span class="badge badge-checked_in tabular">${departures.length}</span>
            </div>
            <div class="schedule-list">
              ${departures.length ? departures.map((b) => `
                <div class="schedule-item">
                  <div class="schedule-item-info">
                    <div class="schedule-item-top">
                      <strong class="mono small">${esc(b.bookingCode)}</strong>
                      <span class="small tabular">${esc(t('plannedLabel'))} ${I18n.formatTimeBA(b.endsAt, ui.lang)}</span>
                      ${b.overstayMinutes > 0 ? `<span class="badge badge-danger">${esc(t('overstayTag'))} +${b.overstayMinutes} min</span>` : ''}
                    </div>
                    <p class="micro muted">${esc(b.vehicle.plate)} · ${esc(t('bayLabel'))} ${esc(b.bayLabel)} · In ${I18n.formatTimeBA(b.checkedInAt, ui.lang)}</p>
                  </div>
                  <button type="button" class="btn-outline btn-sm" data-action="open-checkout" data-id="${esc(b.id)}">${esc(t('actCheckOut'))}</button>
                </div>
              `).join('') : `<p class="small muted">${esc(t('noUpcomingDepartures'))}</p>`}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderBookingActions(b) {
    const parts = [];
    if (b.status === 'confirmed') {
      parts.push(`<button type="button" class="btn-primary btn-sm" data-action="open-checkin" data-id="${esc(b.id)}">${esc(t('actCheckIn'))}</button>`);
      if (b.graceElapsed) {
        parts.push(`<button type="button" class="btn-outline btn-sm" data-action="open-noshow" data-id="${esc(b.id)}">${esc(t('actNoShow'))}</button>`);
      }
    } else if (b.status === 'checked_in') {
      parts.push(`<button type="button" class="btn-primary btn-sm" data-action="open-checkout" data-id="${esc(b.id)}">${esc(t('actCheckOut'))}</button>`);
    }
    parts.push(`<button type="button" class="btn-outline btn-sm" data-action="open-incident" data-code="${esc(b.bookingCode)}" title="${esc(t('actIncident'))}">${esc(t('actIncident'))}</button>`);
    parts.push(`<button type="button" class="btn-link btn-sm" data-action="open-detail" data-id="${esc(b.id)}">${esc(t('actDetails'))}</button>`);
    return parts.join('');
  }

  function renderOperationsView() {
    const fac = ui.context.facility;
    const c = ui.kpis.counts;

    const exceptionsCount = ui.allFacilityBookings.filter((b) =>
      b.status === 'cancelled' || b.status === 'expired' || b.status === 'no_show' || b.hasOpenIncident || b.overstayMinutes > 0
    ).length;

    const statusTabs = [
      ['all', t('filterAll'), c.totalBookings],
      ['confirmed', t('filterConfirmed'), c.expectedArrivals],
      ['checked_in', t('filterCheckedIn'), c.checkedInNow],
      ['completed', t('filterCompleted'), c.completed],
      ['exceptions', t('filterExceptions'), exceptionsCount]
    ];

    const quickCodes = [
      { code: 'PF-2026-8K4M2P', label: t('quickCodeValid') },
      { code: 'PF-2026-3N9R5T', label: t('quickCodeCheckout') },
      { code: 'PF-2026-7W2D4L', label: t('quickCodeOverstay') },
      { code: 'PF-2026-9X1Q6B', label: t('quickCodeForeign') },
      { code: 'PF-2026-5C8V3M', label: t('quickCodeCancelled') },
      { code: 'PF-2026-2H6J9N', label: t('quickCodeExpired') },
      { code: 'PF-2026-000000', label: t('quickCodeInvalid') }
    ];

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(t('heroKicker'))} · ${esc(fac.name)}</div>
            <h1>${esc(t('heroTitle'))}</h1>
            <p class="small muted">${esc(fac.address)} · ${fac.totalCapacity} ${esc(t('spacesUnit'))} · ${esc(t('garageScopeBadge'))}</p>
          </div>
          <div class="page-head-meta">
            <span class="badge badge-sim">${esc(t('simModeChip'))}</span>
            <button type="button" class="btn-outline btn-sm" data-action="open-incident" data-code="">${ic('ic-alert', 'icon-sm')} ${esc(t('newIncidentBtn'))}</button>
          </div>
        </div>

        ${ui.kpis.salesPauseRecommended ? `
          <div class="banner banner-danger" role="alert" id="sales-pause-banner">
            <div class="banner-text">
              <strong>${esc(t('salesPauseTitle'))}</strong>
              <span class="small">${esc(t('salesPauseDesc'))}</span>
            </div>
            <button type="button" class="btn-danger-outline btn-sm" data-action="nav" data-tab="incidents">${esc(t('salesPauseAction'))}</button>
          </div>
        ` : ''}

        <!-- Code Search & Admission Validation Bar -->
        <section class="lookup-panel" aria-label="${esc(t('searchLabel'))}">
          <form id="lookup-form" class="lookup-form">
            <div class="lookup-input-wrap">
              ${ic('ic-search', 'icon-sm')}
              <input
                type="search"
                id="code-search-input"
                value="${esc(ui.searchQuery)}"
                placeholder="${esc(t('searchPlaceholder'))}"
                aria-label="${esc(t('searchLabel'))}"
                autocomplete="off"
              >
            </div>
            <div class="lookup-actions">
              <button type="submit" class="btn-primary" id="btn-validate-code">
                ${ic('ic-check', 'icon-sm')} ${esc(t('validateBtn'))}
              </button>
              ${ui.searchQuery ? `<button type="button" class="btn-outline" id="btn-clear-search" data-action="clear-search">${esc(t('clearSearchBtn'))}</button>` : ''}
            </div>
          </form>
          <div class="quick-codes">
            <span class="micro muted" style="font-weight:700">${esc(t('quickCodesLabel'))}</span>
            ${quickCodes.map((q) => `
              <button type="button" class="quick-code-btn" data-action="quick-validate" data-code="${esc(q.code)}">
                ${esc(q.label)} · <span class="mono">${esc(q.code.slice(-6))}</span>
              </button>
            `).join('')}
          </div>
        </section>

        ${renderValidationCard()}

        <!-- 4 Minimal Summary Stat Cards -->
        <section class="summary-grid" aria-label="Resumen operativo">
          <button type="button" class="stat-card" data-action="filter-status" data-status="confirmed">
            <span class="small muted">${esc(t('kpiArrivalsTitle'))}</span>
            <span class="stat-value tabular" id="stat-arrivals">${c.expectedArrivals}</span>
            <span class="micro muted">${esc(t('kpiArrivalsSub'))}</span>
          </button>
          <button type="button" class="stat-card" data-action="filter-status" data-status="checked_in">
            <span class="small muted">${esc(t('kpiOnSiteTitle'))}</span>
            <span class="stat-value tabular" id="stat-onsite">${c.checkedInNow} <span class="small muted">/ ${fac.totalCapacity}</span></span>
            <span class="micro muted">${esc(t('kpiOnSiteSub'))}</span>
          </button>
          <button type="button" class="stat-card" data-action="filter-status" data-status="checked_in">
            <span class="small muted">${esc(t('kpiDeparturesTitle'))}</span>
            <span class="stat-value tabular" id="stat-departures">${c.checkedInNow}</span>
            <div class="stat-meta">
              <span class="micro muted">${esc(t('kpiDeparturesSub'))}</span>
              ${c.overstayNow > 0 ? `<span class="badge badge-danger">${c.overstayNow} ${esc(t('overstayAlertChip'))}</span>` : ''}
            </div>
          </button>
          <button type="button" class="stat-card" data-action="nav" data-tab="incidents">
            <span class="small muted">${esc(t('kpiIncidentsTitle'))}</span>
            <span class="stat-value tabular" id="stat-incidents">${c.openIncidents}</span>
            <div class="stat-meta">
              <span class="micro muted">${esc(t('kpiIncidentsSub'))}</span>
              ${c.openCapacityIncidents > 0 ? `<span class="badge badge-danger">${c.openCapacityIncidents} ${esc(t('criticalCapacityChip'))}</span>` : ''}
            </div>
          </button>
        </section>

        ${renderScheduleSummary()}

        <!-- Booking Queue -->
        <section class="panel" style="margin-top:16px" aria-labelledby="queue-heading">
          <div class="queue-header">
            <div>
              <h2 id="queue-heading">${esc(t('queueTitle'))}</h2>
            </div>
            <div class="filter-tabs" role="tablist" aria-label="Filtrar por estado">
              ${statusTabs.map(([val, label, count]) => `
                <button type="button" role="tab" aria-selected="${ui.statusFilter === val}" class="filter-tab ${ui.statusFilter === val ? 'active' : ''}" data-action="filter-status" data-status="${val}">
                  ${esc(label)} <span class="tabular">(${count})</span>
                </button>
              `).join('')}
              <select class="filter-select" id="payment-filter-select" aria-label="${esc(t('paymentFilterAll'))}">
                <option value="all" ${ui.paymentFilter === 'all' ? 'selected' : ''}>${esc(t('paymentFilterAll'))}</option>
                <option value="pay_at_garage" ${ui.paymentFilter === 'pay_at_garage' ? 'selected' : ''}>${esc(t('paymentFilterGarage'))}</option>
                <option value="demo_simulated" ${ui.paymentFilter === 'demo_simulated' ? 'selected' : ''}>${esc(t('paymentFilterDemo'))}</option>
              </select>
            </div>
          </div>

          ${ui.bookings.length === 0 ? `
            <div style="padding:24px 0;text-align:center">
              <p class="muted">${esc(t('emptyQueue'))}</p>
              <button type="button" class="btn-link" data-action="reset-filters">${esc(t('resetFiltersBtn'))}</button>
            </div>
          ` : `
            <!-- Desktop Table -->
            <div class="table-wrap">
              <table class="booking-table">
                <thead>
                  <tr>
                    <th>${esc(t('colCode'))}</th>
                    <th>${esc(t('colDriverVehicle'))}</th>
                    <th>${esc(t('colWindow'))}</th>
                    <th>${esc(t('colBayPayment'))}</th>
                    <th>${esc(t('colStatus'))}</th>
                    <th>${esc(t('colActions'))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${ui.bookings.map((b) => {
                    const plannedMin = Domain.diffMinutes(b.startsAt, b.endsAt);
                    return `
                      <tr data-booking-code="${esc(b.bookingCode)}">
                        <td>
                          <strong class="mono">${esc(b.bookingCode)}</strong>
                          <div class="micro muted">${esc(t('bayLabel'))} ${esc(b.bayLabel)}</div>
                        </td>
                        <td>
                          <strong>${esc(b.driverName)}</strong>
                          <div class="micro muted">${esc(t('veh_' + b.vehicle.type))} · ${esc(b.vehicle.plate)} · ${b.vehicle.heightM} m</div>
                        </td>
                        <td class="tabular">
                          <div>${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)} <span class="micro muted">(${I18n.formatDuration(plannedMin, ui.lang)})</span></div>
                          ${b.checkedInAt ? `<div class="micro muted">${esc(t('actualLabel'))}: ${I18n.formatTimeBA(b.checkedInAt, ui.lang)}${b.checkedOutAt ? `–${I18n.formatTimeBA(b.checkedOutAt, ui.lang)} (${I18n.formatDuration(b.actualDurationMinutes, ui.lang)})` : ' → …'}</div>` : ''}
                        </td>
                        <td>
                          <strong class="tabular">${I18n.formatArs(b.totalAmount, ui.lang)}</strong>
                          <div class="micro muted">${esc(paymentLabel(b))}</div>
                        </td>
                        <td>
                          <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">
                            ${statusBadge(b.status)}
                            ${b.overstayMinutes > 0 && b.status === 'checked_in' ? `<span class="badge badge-danger">${esc(t('overstayTag'))} +${b.overstayMinutes}m</span>` : ''}
                            ${b.hasOpenIncident ? `<span class="badge badge-warn">${esc(t('openIncidentTag'))}</span>` : ''}
                          </div>
                        </td>
                        <td>
                          <div class="row-actions">${renderBookingActions(b)}</div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Mobile Responsive Cards -->
            <div class="mobile-cards">
              ${ui.bookings.map((b) => {
                const plannedMin = Domain.diffMinutes(b.startsAt, b.endsAt);
                return `
                  <article class="booking-card" data-booking-code="${esc(b.bookingCode)}">
                    <div class="booking-card-top">
                      <div>
                        <strong class="mono">${esc(b.bookingCode)}</strong>
                        <p class="small">${esc(b.driverName)}</p>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
                        ${statusBadge(b.status)}
                        ${b.overstayMinutes > 0 && b.status === 'checked_in' ? `<span class="badge badge-danger">${esc(t('overstayTag'))} +${b.overstayMinutes}m</span>` : ''}
                      </div>
                    </div>
                    <div class="booking-card-grid">
                      <div>
                        <span class="micro muted">${esc(t('colDriverVehicle'))}</span>
                        <div><strong>${esc(b.vehicle.plate)}</strong> · ${esc(t('veh_' + b.vehicle.type))}</div>
                      </div>
                      <div>
                        <span class="micro muted">${esc(t('colWindow'))}</span>
                        <div class="tabular">${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)} (${I18n.formatDuration(plannedMin, ui.lang)})</div>
                      </div>
                      <div>
                        <span class="micro muted">${esc(t('bayLabel'))}</span>
                        <div><strong>${esc(b.bayLabel)}</strong></div>
                      </div>
                      <div>
                        <span class="micro muted">${esc(t('colBayPayment'))}</span>
                        <div class="tabular"><strong>${I18n.formatArs(b.totalAmount, ui.lang)}</strong></div>
                        <div class="micro muted">${esc(paymentLabel(b))}</div>
                      </div>
                    </div>
                    <div class="row-actions">${renderBookingActions(b)}</div>
                  </article>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // Incidents View (V3-S04 / AC-OP-04)
  // ===========================================================================

  function renderIncidentsView() {
    const filtered = ui.incidents.filter((inc) => {
      if (ui.incidentFilter === 'open') return inc.status !== 'resolved';
      if (ui.incidentFilter === 'resolved') return inc.status === 'resolved';
      return true;
    });

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(ui.context.facility.name)} · V3-S04 / AC-OP-04</div>
            <h1>${esc(t('incidentsTitle'))}</h1>
            <p class="small muted">${esc(t('incidentsSubtitle'))}</p>
          </div>
          <button type="button" class="btn-primary" id="btn-new-incident" data-action="open-incident" data-code="">
            ${ic('ic-alert', 'icon-sm')} ${esc(t('newIncidentBtn'))}
          </button>
        </div>

        <div class="banner banner-warn">
          <div class="banner-text small">${esc(t('protocolBannerAC04'))}</div>
        </div>

        <section class="panel">
          <div class="queue-header">
            <div class="filter-tabs">
              ${[
                ['all', t('incidentFilterAll'), ui.incidents.length],
                ['open', t('incidentFilterOpen'), ui.incidents.filter((i) => i.status !== 'resolved').length],
                ['resolved', t('incidentFilterResolved'), ui.incidents.filter((i) => i.status === 'resolved').length]
              ].map(([val, label, cnt]) => `
                <button type="button" class="filter-tab ${ui.incidentFilter === val ? 'active' : ''}" data-action="filter-incident" data-inc-filter="${val}">
                  ${esc(label)} (${cnt})
                </button>
              `).join('')}
            </div>
          </div>

          ${filtered.length === 0 ? `<p class="muted small">${esc(t('noIncidentsMsg'))}</p>` : `
            <div class="incident-list">
              ${filtered.map((inc) => {
                const elapsed = inc.resolvedAt ? Domain.diffMinutes(inc.createdAt, inc.resolvedAt) : null;
                return `
                  <article class="incident-card sev-${esc(inc.severity)}" data-incident-id="${esc(inc.id)}">
                    <div class="incident-head">
                      <div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px">
                          <strong class="mono">${esc(inc.id)}</strong>
                          ${incidentStatusBadge(inc.status)}
                          ${severityBadge(inc.severity)}
                          ${inc.bookingCode ? `<span class="badge badge-sim mono">${esc(inc.bookingCode)}</span>` : ''}
                          <span class="badge badge-sim">${esc(t('simulatedTag'))}</span>
                        </div>
                        <h3>${esc(t('incType_' + inc.type))}</h3>
                      </div>
                      <div class="row-actions">
                        ${inc.status === 'open' ? `<button type="button" class="btn-outline btn-sm" data-action="escalate-incident" data-id="${esc(inc.id)}">${esc(t('escalateBtn'))}</button>` : ''}
                        ${inc.status !== 'resolved' ? `<button type="button" class="btn-primary btn-sm" data-action="open-resolve-incident" data-id="${esc(inc.id)}">${esc(t('resolveBtn'))}</button>` : ''}
                      </div>
                    </div>
                    <p class="small">${esc(inc.summary)}</p>
                    <div class="incident-meta">
                      <span>Owner: <strong>${esc(inc.owner)}</strong></span>
                      <span>${esc(t('incMitigationLabel'))}: <strong>${esc(t('mit_' + inc.mitigation))}</strong></span>
                      <span class="tabular">${I18n.formatDateTimeBA(inc.createdAt, ui.lang)}</span>
                      ${elapsed !== null ? `<span class="tabular">${esc(t('incStatus_resolved'))}: ${I18n.formatDuration(elapsed, ui.lang)}</span>` : ''}
                    </div>
                    ${inc.resolutionNote ? `<div class="incident-resolution"><strong>${esc(t('incStatus_resolved'))}:</strong> ${esc(inc.resolutionNote)}</div>` : ''}
                  </article>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // KPIs View (V3-S05 / AC-OP-05 / A08)
  // ===========================================================================

  function formatPct(val) {
    return val === null || val === undefined ? t('notAvailable') : `${val}%`;
  }

  function renderKpisView() {
    const k = ui.kpis;
    const r = k.rates;
    const d = k.durations;
    const f = k.financials;

    const governanceRows = [
      {
        name: t('kpiCardFulfillment'),
        value: `${formatPct(r.fulfillmentPct)} (${r.fulfillmentNumerator}/${r.fulfillmentDenominator})`,
        formula: 'attended (checked_in + completed) / eligible confirmed',
        meta: 'Daily shift · booking_events (synthetic) · Platform Ops',
        target: '≥95% (proposed)'
      },
      {
        name: t('kpiCardMismatch'),
        value: `${formatPct(r.inventoryMismatchPct)} (${r.mismatchNumerator}/${r.mismatchDenominator})`,
        formula: 'no_physical_space incidents / confirmed arrivals',
        meta: 'Daily shift · incidents + check-in (synthetic) · Garage Manager',
        target: '0% (proposed)'
      },
      {
        name: t('kpiCardBookedUtil'),
        value: `${formatPct(r.bookedUtilizationPct)} (${r.bookedBayHours} / ${r.sellableBayHours} bay-h)`,
        formula: 'reserved bay-hours / sellable bay-hours',
        meta: 'Daily shift (12h) · bookings intervals · Owner',
        target: 'Baseline first'
      },
      {
        name: t('kpiCardActualUtil'),
        value: `${formatPct(r.actualUtilizationPct)} (${r.actualBayHours} / ${r.sellableBayHours} bay-h)`,
        formula: 'checked-in actual bay-hours / operating bay-hours',
        meta: 'Daily shift (12h) · check-in/out timestamps · Owner',
        target: 'Baseline first'
      },
      {
        name: t('kpiCardResolution'),
        value: d.medianIncidentResolutionMinutes !== null ? I18n.formatDuration(d.medianIncidentResolutionMinutes, ui.lang) : t('notAvailable'),
        formula: 'median(resolved_at - created_at)',
        meta: `Daily shift · ${d.resolvedIncidentCount} resolved (synthetic) · Support`,
        target: '<60 min (proposed)'
      },
      {
        name: t('kpiCardNoShow'),
        value: `${formatPct(r.noShowPct)} (${r.noShowNumerator}/${r.noShowDenominator})`,
        formula: 'verified no-shows / eligible confirmed bookings',
        meta: 'Daily shift · attendance events (synthetic) · Garage Manager',
        target: 'Baseline first'
      }
    ];

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(ui.context.facility.name)} · V3-S05 / AC-OP-05 / A08</div>
            <h1>${esc(t('kpisTitle'))}</h1>
            <p class="small muted">${esc(t('kpisSubtitle'))}</p>
          </div>
          <button type="button" class="btn-outline" id="btn-export-csv" data-action="export-csv">
            ${ic('ic-download', 'icon-sm')} ${esc(t('exportCsvBtn'))}
          </button>
        </div>

        <div class="banner banner-soft">
          <div class="banner-text">
            <strong>${esc(t('kpisDisclaimerTitle'))}</strong>
            <span class="small">${esc(t('kpisDisclaimerBody'))}</span>
          </div>
          <span class="badge badge-sim">${esc(t('syntheticTag'))}</span>
        </div>

        <section class="kpi-grid">
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardFulfillment'))}</span>
            <div class="kpi-num tabular" id="kpi-fulfillment">${esc(formatPct(r.fulfillmentPct))}</div>
            <p class="micro muted">${r.fulfillmentNumerator} / ${r.fulfillmentDenominator} · ${esc(t('syntheticTag'))}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardMismatch'))}</span>
            <div class="kpi-num tabular" id="kpi-mismatch">${esc(formatPct(r.inventoryMismatchPct))}</div>
            <p class="micro muted">${r.mismatchNumerator} / ${r.mismatchDenominator} · ${esc(t('kpiTargetZero'))}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardResolution'))}</span>
            <div class="kpi-num tabular" id="kpi-resolution">${esc(d.medianIncidentResolutionMinutes !== null ? I18n.formatDuration(d.medianIncidentResolutionMinutes, ui.lang) : t('notAvailable'))}</div>
            <p class="micro muted">${d.resolvedIncidentCount} ${esc(t('incStatus_resolved').toLowerCase())} · ${esc(t('kpiTargetUnder60'))}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardBookedUtil'))}</span>
            <div class="kpi-num tabular">${esc(formatPct(r.bookedUtilizationPct))}</div>
            <p class="micro muted">${r.bookedBayHours} bay-h / ${r.sellableBayHours} bay-h (12h shift)</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardActualUtil'))}</span>
            <div class="kpi-num tabular">${esc(formatPct(r.actualUtilizationPct))}</div>
            <p class="micro muted">${r.actualBayHours} ${esc(t('kpiActualNeverInferred'))}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiCardAvgDuration'))}</span>
            <div class="kpi-num tabular" style="font-size:22px">
              ${esc(I18n.formatDuration(d.avgPlannedMinutes, ui.lang))} <span class="muted small">vs</span> ${esc(I18n.formatDuration(d.avgActualMinutes, ui.lang))}
            </div>
            <p class="micro muted">${esc(t('plannedLabel'))} vs. ${esc(t('actualLabel'))} (n=${d.completedSampleCount})</p>
          </article>
        </section>

        <section class="panel">
          <h2>${esc(t('kpiCardFinancial'))}</h2>
          <p class="small muted" style="margin-top:3px">${esc(t('kpiFinancialSubtitle'))}</p>
          <div class="financial-list">
            <div class="financial-row">
              <span>${esc(t('finBookedEstimated'))}</span>
              <strong class="tabular">${I18n.formatArs(f.bookedEstimatedArs, ui.lang)}</strong>
            </div>
            <div class="financial-row">
              <span>${esc(t('finPayAtGaragePending'))}</span>
              <strong class="tabular">${I18n.formatArs(f.payAtGaragePendingArs, ui.lang)}</strong>
            </div>
            <div class="financial-row">
              <span>${esc(t('finPayAtGarageSimSettled'))}</span>
              <strong class="tabular">${I18n.formatArs(f.payAtGarageSimulatedSettledArs, ui.lang)}</strong>
            </div>
            <div class="financial-row">
              <span>${esc(t('finDemoSimulated'))}</span>
              <strong class="tabular">${I18n.formatArs(f.demoSimulatedApprovedArs, ui.lang)}</strong>
            </div>
            <div class="financial-row">
              <span>${esc(t('finExternalCollected'))}</span>
              <span class="badge badge-sim">${esc(t('finMpDisabledNote'))}</span>
            </div>
          </div>
        </section>

        <section class="panel" style="margin-top:16px">
          <h2>${esc(t('kpiTableTitle'))}</h2>
          <div class="table-wrap" style="display:block;margin-top:12px">
            <table class="booking-table">
              <thead>
                <tr>
                  <th>${esc(t('kpiColMetric'))}</th>
                  <th>${esc(t('kpiColValue'))}</th>
                  <th>${esc(t('kpiColFormula'))}</th>
                  <th>${esc(t('kpiColMeta'))}</th>
                  <th>${esc(t('kpiColTarget'))}</th>
                </tr>
              </thead>
              <tbody>
                ${governanceRows.map((row) => `
                  <tr>
                    <td><strong>${esc(row.name)}</strong></td>
                    <td class="tabular"><strong>${esc(row.value)}</strong></td>
                    <td class="micro mono">${esc(row.formula)}</td>
                    <td class="micro muted">${esc(row.meta)}</td>
                    <td class="micro">${esc(row.target)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // Accessible Dialogs (Check-in, Check-out, No-Show, Detail, Incident, QA Sim)
  // ===========================================================================

  function openDialog(title, htmlContent) {
    ui.lastFocus = document.activeElement;
    const dlg = document.getElementById('op-dialog');
    document.getElementById('op-dialog-title').textContent = title;
    document.getElementById('op-dialog-body').innerHTML = htmlContent;
    if (!dlg.open) dlg.showModal();
  }

  function closeDialog() {
    const dlg = document.getElementById('op-dialog');
    if (dlg && dlg.open) dlg.close();
  }

  function openCheckInModal(bookingId) {
    const b = ui.allFacilityBookings.find((x) => x.id === bookingId);
    if (!b) return;
    const defaultTime = I18n.toBaInputDateTime(ui.context.referenceNowIso);

    openDialog(t('checkInDialogTitle'), `
      <p class="small muted">${esc(t('checkInDialogDesc'))}</p>
      <div class="panel" style="margin-top:12px;padding:12px;background:var(--panel-subtle)">
        <strong class="mono">${esc(b.bookingCode)}</strong> · ${esc(b.driverName)}<br>
        <span class="small muted">${esc(t('veh_' + b.vehicle.type))} ${esc(b.vehicle.plate)} (${b.vehicle.heightM} m) · ${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)} ART</span>
      </div>
      <form id="form-checkin" data-booking-id="${esc(b.id)}">
        <span class="field-label">${esc(t('physicalSpaceQuestion'))}</span>
        <label class="radio-card">
          <input type="radio" name="space_ok" value="yes" checked>
          <span class="small"><strong>${esc(t('physicalSpaceYes'))}</strong></span>
        </label>
        <label class="radio-card">
          <input type="radio" name="space_ok" value="no">
          <span class="small"><strong>${esc(t('physicalSpaceNo'))}</strong></span>
        </label>

        <div id="no-space-alert" class="banner banner-danger" style="margin-top:12px" hidden>
          <div class="banner-text small">${esc(t('physicalSpaceWarning'))}</div>
          <button type="button" class="btn-danger-outline btn-sm" id="btn-trigger-cap-incident" data-code="${esc(b.bookingCode)}">
            ${esc(t('goToCapacityIncidentBtn'))}
          </button>
        </div>

        <div id="checkin-fields">
          <label class="field-label">${esc(t('assignedBayInput'))}
            <input type="text" id="ci-bay" value="${esc(b.bayLabel)}" required>
          </label>
          <label class="field-label">${esc(t('checkInTimeInput'))}
            <input type="datetime-local" id="ci-time" value="${esc(defaultTime)}" required>
          </label>
          <label class="field-label">${esc(t('operatorNoteInput'))}
            <textarea id="ci-note" placeholder="${esc(t('operatorNotePlaceholder'))}"></textarea>
          </label>
        </div>

        <p id="ci-error" class="banner banner-danger small" role="alert" hidden></p>

        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-submit-checkin">${esc(t('confirmCheckInBtn'))}</button>
        </div>
      </form>
    `);

    const form = document.getElementById('form-checkin');
    const radios = form.querySelectorAll('input[name="space_ok"]');
    const updateSpaceState = () => {
      const hasSpace = form.querySelector('input[name="space_ok"]:checked').value === 'yes';
      document.getElementById('no-space-alert').hidden = hasSpace;
      document.getElementById('checkin-fields').hidden = !hasSpace;
      document.getElementById('btn-submit-checkin').disabled = !hasSpace;
    };
    radios.forEach((r) => r.addEventListener('change', updateSpaceState));

    document.getElementById('btn-trigger-cap-incident').addEventListener('click', () => {
      closeDialog();
      openIncidentModal(b.bookingCode, 'no_physical_space');
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const hasSpace = form.querySelector('input[name="space_ok"]:checked').value === 'yes';
      const isoTime = I18n.fromBaInputDateTime(document.getElementById('ci-time').value);
      const res = await adapter.performCheckIn(ui.context.facility.id, b.id, {
        physicalSpaceAvailable: hasSpace,
        bayLabel: document.getElementById('ci-bay').value,
        checkedInAt: isoTime || ui.context.referenceNowIso,
        note: document.getElementById('ci-note').value,
        idempotencyKey: 'ui-ci-' + b.id
      });
      if (!res.ok) {
        const err = document.getElementById('ci-error');
        err.textContent = res.message || res.code;
        err.hidden = false;
        return;
      }
      closeDialog();
      if (ui.validationResult && ui.validationResult.booking && ui.validationResult.booking.id === b.id) {
        ui.validationResult = await adapter.validateBookingCode(ui.context.facility.id, b.bookingCode);
      }
      showToast(res.idempotentReplay ? t('checkInIdempotentToast') : `${t('checkInSuccessToast')} ${b.bookingCode}`);
      await refreshData();
    });
  }

  function openCheckOutModal(bookingId) {
    const b = ui.allFacilityBookings.find((x) => x.id === bookingId);
    if (!b) return;
    const defaultTime = I18n.toBaInputDateTime(ui.context.referenceNowIso);
    const plannedMin = Domain.diffMinutes(b.startsAt, b.endsAt);

    openDialog(t('checkOutDialogTitle'), `
      <p class="small muted">${esc(t('checkOutDialogDesc'))}</p>
      <p class="small muted" id="checkout-clock-hint">${ui.lang==='en'?'Simulated clock: advance +30 min before checkout if it has not passed check-in. No real payment is recorded.':'Reloj simulado: avanzá +30 min antes del egreso si aún no superó el ingreso. No se registra un pago real.'}</p>
      <div class="panel" style="margin-top:12px;padding:12px;background:var(--panel-subtle)">
        <strong class="mono">${esc(b.bookingCode)}</strong> · ${esc(b.driverName)} (${esc(b.vehicle.plate)})<br>
        <span class="small muted">Check-in: ${I18n.formatDateTimeBA(b.checkedInAt, ui.lang)} · ${esc(t('plannedLabel'))}: ${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)}</span>
      </div>
      <form id="form-checkout">
        <label class="field-label">${esc(t('checkOutTimeInput'))}
          <input type="datetime-local" id="co-time" value="${esc(defaultTime)}" required>
        </label>

        <div class="validation-grid" style="grid-template-columns:repeat(2,1fr);margin:12px 0">
          <div class="validation-field">
            <span class="label">${esc(t('plannedDurationLabel'))}</span>
            <strong class="tabular">${I18n.formatDuration(plannedMin, ui.lang)}</strong>
          </div>
          <div class="validation-field">
            <span class="label">${esc(t('effectiveDurationLabel'))}</span>
            <strong class="tabular" id="co-effective-preview">—</strong>
          </div>
        </div>

        <div id="co-overstay-box" class="banner banner-warn" hidden>
          <div class="banner-text small">
            <strong id="co-overstay-title">${esc(t('overstayDetectedTitle'))}</strong>
            <span>${esc(t('overstayDetectedBody'))}</span>
            <label class="field-label" style="margin-top:8px">${esc(t('overstayHandlingLabel'))}
              <select id="co-overstay-handling">
                <option value="verify_on_site">${esc(t('overstayOptReview'))}</option>
                <option value="operational_grace_demo">${esc(t('overstayOptGrace'))}</option>
                <option value="escalate_support">${esc(t('overstayOptEscalate'))}</option>
              </select>
            </label>
          </div>
        </div>

        ${b.paymentMethod === 'pay_at_garage' && b.paymentStatus === 'pending' ? `
          <label class="checkbox-row">
            <input type="checkbox" id="co-garage-paid">
            <span>${esc(t('payAtGarageCheckLabel'))} (<strong>${I18n.formatArs(b.totalAmount, ui.lang)}</strong>)</span>
          </label>
        ` : ''}

        <label class="field-label">${esc(t('operatorNoteInput'))}
          <textarea id="co-note"></textarea>
        </label>

        <p id="co-error" class="banner banner-danger small" role="alert" hidden></p>

        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-submit-checkout">${esc(t('confirmCheckOutBtn'))}</button>
        </div>
      </form>
    `);

    const timeInput = document.getElementById('co-time');
    const updatePreview = () => {
      const outIso = I18n.fromBaInputDateTime(timeInput.value);
      const eff = outIso ? Domain.diffMinutes(b.checkedInAt, outIso) : null;
      const preview = document.getElementById('co-effective-preview');
      const overBox = document.getElementById('co-overstay-box');
      const errBox = document.getElementById('co-error');
      const submitBtn = document.getElementById('btn-submit-checkout');

      if (eff === null || eff <= 0) {
        preview.textContent = t('notAvailable');
        errBox.textContent = t('checkOutErrorBeforeIn');
        errBox.hidden = false;
        overBox.hidden = true;
        submitBtn.disabled = true;
        return;
      }
      errBox.hidden = true;
      submitBtn.disabled = false;
      preview.textContent = I18n.formatDuration(eff, ui.lang);

      const over = Math.max(0, Domain.diffMinutes(b.endsAt, outIso) || 0);
      if (over > 0) {
        document.getElementById('co-overstay-title').textContent = `${t('overstayDetectedTitle')} (+${over} min)`;
        overBox.hidden = false;
      } else {
        overBox.hidden = true;
      }
    };
    timeInput.addEventListener('input', updatePreview);
    updatePreview();

    document.getElementById('form-checkout').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const outIso = I18n.fromBaInputDateTime(timeInput.value);
      const garageCheck = document.getElementById('co-garage-paid');
      const res = await adapter.performCheckOut(ui.context.facility.id, b.id, {
        checkedOutAt: outIso,
        overstayHandling: document.getElementById('co-overstay-handling').value,
        markGaragePaymentRecorded: garageCheck ? garageCheck.checked : false,
        note: document.getElementById('co-note').value
      });
      if (!res.ok) {
        const err = document.getElementById('co-error');
        err.textContent = res.code === 'INVALID_CHECKOUT_TIME' ? t('checkOutErrorBeforeIn') : res.code;
        err.hidden = false;
        return;
      }
      closeDialog();
      if (ui.validationResult && ui.validationResult.booking && ui.validationResult.booking.id === b.id) {
        ui.validationResult = await adapter.validateBookingCode(ui.context.facility.id, b.bookingCode);
      }
      showToast(`${t('checkOutSuccessToast')} ${b.bookingCode} (${I18n.formatDuration(res.actualDurationMinutes, ui.lang)})`);
      await refreshData();
    });
  }

  function openNoShowModal(bookingId) {
    const b = ui.allFacilityBookings.find((x) => x.id === bookingId);
    if (!b) return;
    openDialog(t('noShowDialogTitle'), `
      <p class="small muted">${esc(t('noShowDialogDesc'))}</p>
      <form id="form-noshow">
        <label class="field-label">${esc(t('noShowReasonLabel'))}
          <textarea id="ns-note" required placeholder="${esc(t('noShowReasonPlaceholder'))}"></textarea>
        </label>
        <p id="ns-error" class="banner banner-danger small" role="alert" hidden></p>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-submit-noshow">${esc(t('confirmNoShowBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-noshow').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const res = await adapter.recordVerifiedNoShow(ui.context.facility.id, b.id, {
        note: document.getElementById('ns-note').value
      });
      if (!res.ok) {
        const err = document.getElementById('ns-error');
        err.textContent = res.code === 'GRACE_PERIOD_NOT_ELAPSED' ? t('noShowTooEarlyError') : res.code;
        err.hidden = false;
        return;
      }
      closeDialog();
      showToast(`${t('noShowSuccessToast')} ${b.bookingCode}`);
      await refreshData();
    });
  }

  async function openDetailModal(bookingId) {
    const res = await adapter.getBookingTimeline(ui.context.facility.id, bookingId);
    if (!res.ok) return;
    const b = res.booking;
    const plannedMin = Domain.diffMinutes(b.startsAt, b.endsAt);

    openDialog(`${t('detailDialogTitle')} · ${b.bookingCode}`, `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        ${statusBadge(b.status)}
        <span class="badge badge-sim">${esc(t('syntheticTag'))}</span>
      </div>

      <h3>${esc(t('detailBookingSection'))}</h3>
      <p class="small muted" style="margin-top:4px">
        ${esc(b.driverName)} · ${esc(t('veh_' + b.vehicle.type))} ${esc(b.vehicle.plate)} (${esc(b.vehicle.makeModel)}, ${b.vehicle.heightM} m) · ${esc(t('bayLabel'))} ${esc(b.bayLabel)}
      </p>

      <h3 style="margin-top:16px">${esc(t('detailTimingSection'))}</h3>
      <div class="validation-grid" style="grid-template-columns:repeat(2,1fr);margin-top:6px">
        <div class="validation-field">
          <span class="label">${esc(t('plannedLabel'))}</span>
          <strong class="tabular">${I18n.formatTimeBA(b.startsAt, ui.lang)}–${I18n.formatTimeBA(b.endsAt, ui.lang)} (${I18n.formatDuration(plannedMin, ui.lang)})</strong>
        </div>
        <div class="validation-field">
          <span class="label">${esc(t('actualLabel'))}</span>
          <strong class="tabular">${b.checkedInAt ? `${I18n.formatTimeBA(b.checkedInAt, ui.lang)} → ${b.checkedOutAt ? `${I18n.formatTimeBA(b.checkedOutAt, ui.lang)} (${I18n.formatDuration(b.actualDurationMinutes, ui.lang)})` : '…'}` : esc(t('notRecordedYet'))}</strong>
        </div>
      </div>

      <h3>${esc(t('detailPaymentSection'))}</h3>
      <p class="small" style="margin-top:4px">
        <strong class="tabular">${I18n.formatArs(b.totalAmount, ui.lang)}</strong> · ${esc(paymentLabel(b))}
      </p>

      <h3 style="margin-top:16px">${esc(t('detailTimelineSection'))}</h3>
      <ul class="timeline-list">
        ${res.events.map((ev) => `
          <li>
            <div class="small">
              <strong class="mono">${esc(ev.type)}</strong>
              <span class="micro muted tabular"> · ${I18n.formatDateTimeBA(ev.at, ui.lang)} · ${esc(ev.actor)}</span>
              ${ev.simulated ? `<span class="badge badge-sim" style="margin-left:4px">${esc(t('simulatedTag'))}</span>` : ''}
            </div>
            <p class="micro muted" style="margin-top:2px">${esc(ev.note)}</p>
          </li>
        `).join('')}
      </ul>

      <div class="dialog-footer">
        <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('closeBtn'))}</button>
      </div>
    `);
  }

  function openIncidentModal(prefillCode, prefillType) {
    const typeVal = prefillType || 'no_physical_space';
    openDialog(t('incidentDialogTitle'), `
      <div class="banner banner-warn small" style="margin-bottom:10px">${esc(t('protocolBannerAC04'))}</div>
      <form id="form-incident">
        <label class="field-label">${esc(t('incTypeLabel'))}
          <select id="inc-type">
            ${['no_physical_space', 'garage_closed', 'arrival_out_of_conditions', 'overstay_conflict', 'payment_discrepancy', 'other_operational'].map((k) => `
              <option value="${k}" ${typeVal === k ? 'selected' : ''}>${esc(t('incType_' + k))}</option>
            `).join('')}
          </select>
        </label>
        <label class="field-label">${esc(t('incSeverityLabel'))}
          <select id="inc-severity">
            <option value="high" ${typeVal === 'no_physical_space' ? 'selected' : ''}>${esc(t('sev_high'))}</option>
            <option value="medium" ${typeVal !== 'no_physical_space' ? 'selected' : ''}>${esc(t('sev_medium'))}</option>
            <option value="low">${esc(t('sev_low'))}</option>
          </select>
        </label>
        <label class="field-label">${esc(t('incBookingLabel'))}
          <input type="text" id="inc-code" value="${esc(prefillCode || '')}" placeholder="PF-2026-XXXXXX">
        </label>
        <label class="field-label">${esc(t('incOwnerLabel'))}
          <select id="inc-owner">
            <option value="Platform Ops / Support">Platform Ops / Support</option>
            <option value="Garage Manager">Garage Manager</option>
            <option value="Finance">Finance</option>
            <option value="Technology">Technology</option>
          </select>
        </label>
        <label class="field-label">${esc(t('incMitigationLabel'))}
          <select id="inc-mitigation">
            ${['pause_sales', 'alternative_garage', 'refund_review', 'bay_reassignment', 'support_escalation'].map((m) => `
              <option value="${m}">${esc(t('mit_' + m))}</option>
            `).join('')}
          </select>
        </label>
        <label class="field-label">${esc(t('incSummaryLabel'))}
          <textarea id="inc-summary" required placeholder="${esc(t('incSummaryPlaceholder'))}"></textarea>
        </label>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-submit-incident">${esc(t('submitIncidentBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-incident').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const res = await adapter.createIncident(ui.context.facility.id, {
        type: document.getElementById('inc-type').value,
        severity: document.getElementById('inc-severity').value,
        bookingCode: document.getElementById('inc-code').value,
        owner: document.getElementById('inc-owner').value,
        mitigation: document.getElementById('inc-mitigation').value,
        summary: document.getElementById('inc-summary').value
      });
      if (!res.ok) return;
      closeDialog();
      showToast(`${t('incidentCreatedToast')} ${res.incident.id}`);
      await refreshData();
    });
  }

  function openResolveIncidentModal(incidentId) {
    openDialog(`${t('resolveDialogTitle')} · ${incidentId}`, `
      <form id="form-resolve-inc">
        <label class="field-label">${esc(t('resolveNoteLabel'))}
          <textarea id="res-note" required placeholder="${esc(t('resolveNotePlaceholder'))}"></textarea>
        </label>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-confirm-resolve">${esc(t('confirmResolveBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-resolve-inc').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const res = await adapter.updateIncidentStatus(ui.context.facility.id, incidentId, {
        status: 'resolved',
        resolutionNote: document.getElementById('res-note').value
      });
      if (!res.ok) return;
      closeDialog();
      showToast(t('incidentUpdatedToast'));
      await refreshData();
    });
  }

  function openSimControlModal() {
    const activeEmail = ui.context && ui.context.actor ? ui.context.actor.email : '';
    const labels = {
      'op-obelisco': t('simActorObelisco'),
      'op-recoleta': t('simActorRecoleta'),
      'driver-blocked': t('simActorDriver')
    };

    openDialog(t('simDialogTitle'), `
      <p class="small muted">${esc(t('simDialogDesc'))}</p>
      <form id="form-sim-actor">
        <label class="field-label">${esc(t('simActorLabel'))}
          <select id="sim-actor-select">
            ${ui.context.availableActors.map((a) => `
              <option value="${esc(a.key)}" ${a.email === activeEmail ? 'selected' : ''}>${esc(labels[a.key] || a.fullName)}</option>
            `).join('')}
          </select>
        </label>
        <p class="micro muted" style="margin-top:10px">${esc(t('simContractNote'))}</p>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="reset-demo-modal">${esc(t('resetDemoBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-apply-sim">${esc(t('applySimBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-sim-actor').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nextKey = document.getElementById('sim-actor-select').value;
      ui.validationResult = null;
      ui.searchQuery = '';
      await adapter.setSimulatedActor(nextKey);
      closeDialog();
      await refreshData();
    });
  }

  // ===========================================================================
  // Render Root & Event Binding
  // ===========================================================================

  function render() {
    document.documentElement.lang = ui.lang;
    document.title = t('appTitle');
    document.body.classList.toggle('dark', ui.dark);
    document.documentElement.dataset.theme = ui.dark ? 'dark' : 'light';

    const authorized = ui.context && ui.context.facility &&
      Domain.isOperatorAuthorizedForFacility(ui.context.actor, ui.context.facility.id);

    let mainHtml = '';
    if (!authorized) {
      mainHtml = renderAccessDenied();
    } else if (ui.tab === 'incidents') {
      mainHtml = renderIncidentsView();
    } else if (ui.tab === 'kpis') {
      mainHtml = renderKpisView();
    } else {
      mainHtml = renderOperationsView();
    }

    document.getElementById('app').innerHTML = `
      ${renderHeader()}
      ${mainHtml}
      <footer class="app-footer">${esc(t('footerNote'))}</footer>
      ${renderBottomNav()}
    `;

    bindDynamicEvents();
  }

  function bindDynamicEvents() {
    const form = document.getElementById('lookup-form');
    if (form) {
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const input = document.getElementById('code-search-input');
        ui.searchQuery = input ? input.value.trim() : '';
        ui.validationResult = await adapter.validateBookingCode(ui.context.facility.id, ui.searchQuery);
        await refreshData();
      });
    }

    const searchInput = document.getElementById('code-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', async (ev) => {
        ui.searchQuery = ev.target.value;
        const filtered = await adapter.listGarageBookings(ui.context.facility.id, {
          statusGroup: ui.statusFilter,
          paymentMethod: ui.paymentFilter,
          query: ui.searchQuery
        });
        ui.bookings = filtered.ok ? filtered.bookings : [];
        // Re-render only when cleared or let user press Enter/Validate without losing input focus
        if (!ui.searchQuery) {
          ui.validationResult = null;
          render();
          const fresh = document.getElementById('code-search-input');
          if (fresh) fresh.focus();
        }
      });
    }

    const paySelect = document.getElementById('payment-filter-select');
    if (paySelect) {
      paySelect.addEventListener('change', async (ev) => {
        ui.paymentFilter = ev.target.value;
        await refreshData();
      });
    }
  }

  // Global delegated click listener (covers header, main, bottom nav, and dialogs)
  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'nav') {
      ui.tab = btn.getAttribute('data-tab');
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (action === 'toggle-theme') {
      ui.dark = !ui.dark;
      writePref(PREF_THEME_KEY, ui.dark ? 'dark' : 'light');
      render();
    } else if (action === 'toggle-lang') {
      ui.lang = ui.lang === 'es' ? 'en' : 'es';
      writePref(PREF_LANG_KEY, ui.lang);
      render();
    } else if (action === 'open-sim') {
      openSimControlModal();
    } else if (action === 'restore-operator') {
      await adapter.setSimulatedActor('op-obelisco');
      ui.tab = 'operations';
      await refreshData();
    } else if (action === 'quick-validate') {
      const code = btn.getAttribute('data-code');
      ui.searchQuery = code;
      ui.validationResult = await adapter.validateBookingCode(ui.context.facility.id, code);
      await refreshData();
    } else if (action === 'clear-search') {
      ui.searchQuery = '';
      ui.validationResult = null;
      await refreshData();
    } else if (action === 'dismiss-validation') {
      ui.validationResult = null;
      render();
    } else if (action === 'filter-status') {
      ui.tab = 'operations';
      ui.statusFilter = btn.getAttribute('data-status');
      await refreshData();
    } else if (action === 'reset-filters') {
      ui.statusFilter = 'all';
      ui.paymentFilter = 'all';
      ui.searchQuery = '';
      ui.validationResult = null;
      await refreshData();
    } else if (action === 'open-checkin') {
      openCheckInModal(btn.getAttribute('data-id'));
    } else if (action === 'open-checkout') {
      openCheckOutModal(btn.getAttribute('data-id'));
    } else if (action === 'open-noshow') {
      openNoShowModal(btn.getAttribute('data-id'));
    } else if (action === 'open-detail') {
      await openDetailModal(btn.getAttribute('data-id'));
    } else if (action === 'open-incident') {
      openIncidentModal(btn.getAttribute('data-code') || '', '');
    } else if (action === 'filter-incident') {
      ui.incidentFilter = btn.getAttribute('data-inc-filter');
      render();
    } else if (action === 'escalate-incident') {
      await adapter.updateIncidentStatus(ui.context.facility.id, btn.getAttribute('data-id'), { status: 'escalated' });
      showToast(t('incidentUpdatedToast'));
      await refreshData();
    } else if (action === 'open-resolve-incident') {
      openResolveIncidentModal(btn.getAttribute('data-id'));
    } else if (action === 'advance-clock') {
      await adapter.advanceSimulatedClock(30);
      if (ui.validationResult && ui.searchQuery) {
        ui.validationResult = await adapter.validateBookingCode(ui.context.facility.id, ui.searchQuery);
      }
      await refreshData();
    } else if (action === 'reset-demo' || action === 'reset-demo-modal') {
      await adapter.resetDemoData();
      ui.validationResult = null;
      ui.searchQuery = '';
      ui.statusFilter = 'all';
      ui.paymentFilter = 'all';
      closeDialog();
      await refreshData();
    } else if (action === 'export-csv') {
      const csv = Domain.buildSyntheticCsvReport(ui.context.facility, ui.allFacilityBookings, ui.incidents, ui.kpis);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `parkfinder-operator-${ui.context.facility.slug}-synthetic.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(t('csvExportedToast'));
    } else if (action === 'close-dialog') {
      closeDialog();
    }
  });

  // Dialog close button & focus restoration
  const dlg = document.getElementById('op-dialog');
  document.getElementById('op-dialog-close').addEventListener('click', closeDialog);
  dlg.addEventListener('close', () => {
    if (ui.lastFocus && ui.lastFocus.isConnected) {
      ui.lastFocus.focus();
    }
  });

  // Boot
  refreshData();
})();

}
