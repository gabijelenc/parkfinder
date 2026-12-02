if (!window.ParkFinderRuntime || window.ParkFinderRuntime.isAcademic || (window.ParkFinderRuntime.valid && window.ParkFinderRuntime.isOnline && window.ParkFinderRuntime.onlineServicesEnabled)) {
/* =============================================================================
 * parkFinder — ParkFinder EV + V3 Add-ons (Antigravity Independent Module)
 * addons-app.js — Interactive Urban Minimal v0.2 UI Controller
 * ============================================================================= */
(async function () {
  'use strict';
  const hosted = window.ParkFinderRuntime && window.ParkFinderRuntime.isOnline;
  if (hosted && !(await window.ParkFinderHostedServices.initialize())) return;

  const Catalog = window.ParkFinderAddonsCatalog;
  const I18n = window.ParkFinderAddonsI18n;
  const Domain = window.ParkFinderAddonsDomain;
  const EvDomain = window.ParkFinderEvDomain;
  const AdapterFactory = window.ParkFinderAddonsAdapter;

  const PREF_LANG_KEY = 'parkfinder_v3_addons_lang';
  const PREF_THEME_KEY = 'parkfinder_v3_addons_theme';

  // EV Pilot is OFF by default outside demo; standalone demo HTML activates it unless ?ev=0
  const urlParams = new URLSearchParams(window.location.search);
  const demoEvDefault = urlParams.get('ev') === '1'; // Strictly OFF by default outside explicit ?ev=1 demo opt-in

  const adapter = window.ParkFinderCustomAddonsAdapter
    || AdapterFactory.createSyntheticAddonsAdapter({ evPilotEnabled: demoEvDefault });

  const ui = {
    lang: readPref(PREF_LANG_KEY, 'es'),
    dark: readPref(PREF_THEME_KEY, 'light') === 'dark',
    tab: 'driver', // 'driver' | 'operator' | 'metrics'
    facilityId: 'fac-obelisco',
    filterEvGaragesOnly: false,
    vehicleType: 'car',
    vehicleProfileKey: 'ev_compact',
    startsAtIso: '2026-11-30T10:00:00-03:00',
    stayDurationMinutes: 120,
    paymentMethod: 'pay_at_garage',
    selectedCodes: [], // AC-ADD-01: NEVER preselected!
    selectedChargerId: null, // Optional EV charger: NEVER preselected!
    consentGranted: false,
    quote: null,
    quoteStale: false,
    slotContention: null,
    overlapNotice: null,
    opFilter: 'all',
    context: null,
    catalogData: null,
    chargersData: null,
    sessionBookings: [],
    operatorData: null,
    operatorEvData: null,
    metricsData: null,
    lastFocus: null,
    toastTimer: null
  };

  function readPref(key, fallback) {
    try { return window.localStorage.getItem(key) || fallback; } catch (_e) { return fallback; }
  }

  function writePref(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_e) { /* ignore */ }
  }

  function t(key) { return I18n.t(ui.lang, key); }
  function esc(val) { return I18n.escapeHtml(val); }
  function ic(name, cls) {
    return `<svg class="icon ${cls || ''}" aria-hidden="true" viewBox="0 0 24 24"><use href="#${name}"/></svg>`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  function orderStatusBadge(status) {
    const map = {
      requested: 'badge-warn',
      assigned: 'badge-info',
      in_progress: 'badge-info',
      delayed: 'badge-warn',
      completed: 'badge-soft',
      incomplete: 'badge-danger',
      cancelled: 'badge-neutral'
    };
    return `<span class="badge ${map[status] || 'badge-neutral'}">${esc(t('svcStatus_' + status))}</span>`;
  }

  function evStatusBadge(status) {
    const map = {
      available: 'badge-soft',
      reserved: 'badge-info',
      charging: 'badge-info',
      completed: 'badge-soft',
      interrupted: 'badge-warn',
      out_of_service: 'badge-danger',
      cancelled: 'badge-neutral'
    };
    return `<span class="badge ${map[status] || 'badge-neutral'}">${esc(t('evStatus_' + status))}</span>`;
  }

  function syncVehicleProfileFromType(type) {
    if (type === 'motorcycle') ui.vehicleProfileKey = 'ice_motorcycle';
    else if (type === 'suv') ui.vehicleProfileKey = 'ev_suv_ccs2';
    else if (type === 'car') ui.vehicleProfileKey = 'ev_compact';
    else ui.vehicleProfileKey = 'ice_car';
  }

  function showActionFailure(result) {
    const en=ui.lang==='en';
    const active=result && ['ACTIVE_EV_SESSION_IN_PROGRESS','ACTIVE_WASH_SERVICE_IN_PROGRESS'].includes(result.code);
    showToast(active
      ? (en?'Finish or safely interrupt the active wash/EV session before cancelling. Parking is unchanged.':'Finalizá o interrumpí de forma segura el lavado o la carga EV antes de cancelar. El estacionamiento no cambió.')
      : (en?'Action not confirmed. Check the local laboratory and retry after reviewing the state.':'Acción no confirmada. Revisá el laboratorio local y reintentá tras comprobar el estado.'));
  }

  async function refreshAll(options) {
    try {
      await refreshAllImpl(options);
      document.getElementById('local-recovery')?.remove();
    } catch (error) {
      let panel=document.getElementById('local-recovery');
      if (!panel) {
        panel=document.createElement('section');panel.id='local-recovery';panel.className='banner banner-danger';panel.setAttribute('role','alert');
        document.getElementById('app').prepend(panel);
      }
      const en=ui.lang==='en';
      panel.replaceChildren();
      const title=document.createElement(document.querySelector('#app h1')?'h2':'h1');title.textContent=en?'Services temporarily unavailable':'Servicios temporalmente no disponibles';
      const text=document.createElement('p');text.textContent=error.code==='OPERATIONAL_STATE_CONFLICT'
        ? (en?'Parking and operational state disagree. Stop and review local data.':'El estacionamiento y el estado operativo no coinciden. Detené el flujo y revisá los datos locales.')
        : (en?'Check the local laboratory, then retry. No confirmation was sent automatically.':'Revisá el laboratorio local y reintentá. No se envió una confirmación automática.');
      const retry=document.createElement('button');retry.type='button';retry.className='btn-primary';retry.textContent=en?'Retry':'Reintentar';retry.onclick=async()=>{retry.disabled=true;await refreshAll({recalculateQuote:true});retry.disabled=false;};
      panel.append(title,text,retry);
    }
  }

  async function refreshAllImpl(options) {
    const opts = options || {};
    ui.context = await adapter.getContext();
    if (!ui.context.ok) throw Object.assign(new Error(ui.context.code),{code:ui.context.code});
    if (ui.context.linkedParking) {
      const b = ui.context.linkedParking;
      ui.facilityId = b.facilitySlug.replace('garage-', 'fac-');
      ui.vehicleType = b.vehicleSnapshot.vehicle_type || 'car';
      ui.startsAtIso = b.startsAt;
      ui.stayDurationMinutes = Math.round((Date.parse(b.endsAt)-Date.parse(b.startsAt))/60000);
    }

    // If EV-only filter is active and current garage has 0 chargers, switch cleanly to first EV garage
    if (ui.filterEvGaragesOnly) {
      const currentFac = ui.context.facilities.find((f) => f.id === ui.facilityId);
      if (!currentFac || !currentFac.hasEvChargers) {
        const firstEv = ui.context.facilities.find((f) => f.hasEvChargers);
        if (firstEv) ui.facilityId = firstEv.id;
      }
    }

    ui.catalogData = await adapter.listFacilityCatalog(ui.facilityId, ui.vehicleType, ui.stayDurationMinutes);
    if (!ui.catalogData.ok) throw Object.assign(new Error(ui.catalogData.code),{code:ui.catalogData.code});
    ui.chargersData = await adapter.listFacilityChargers(ui.facilityId, {
      vehicleProfileKey: ui.vehicleProfileKey,
      startsAtIso: ui.startsAtIso,
      stayDurationMinutes: ui.stayDurationMinutes
    });

    // Clear selected charger if EV pilot disabled or charger belongs to another garage
    if (!ui.context.evPilotEnabled) {
      ui.selectedChargerId = null;
    } else if (ui.selectedChargerId) {
      const ch = (ui.chargersData.chargers || []).find((c) => c.id === ui.selectedChargerId);
      if (!ch || (!ch.eligibility.eligible && opts.recalculateQuote)) {
        ui.selectedChargerId = null;
      }
    }

    const bookingsRes = await adapter.listSessionBookings();
    ui.sessionBookings = bookingsRes.ok ? bookingsRes.bookings : [];

    if (!ui.quote || opts.recalculateQuote) {
      const qRes = await adapter.quoteBookingWithAddons({
        facilityId: ui.facilityId,
        vehicleType: ui.vehicleType,
        vehicleProfileKey: ui.vehicleProfileKey,
        startsAtIso: ui.startsAtIso,
        stayDurationMinutes: ui.stayDurationMinutes,
        selectedCodes: ui.selectedCodes,
        chargerId: ui.selectedChargerId
      });
      ui.integrationError = qRes.ok ? null : qRes.code;
      if (qRes.ok) {
        ui.quote = qRes.quote;
        ui.selectedCodes = qRes.quote.selectedCodes.slice();
        if (!qRes.quote.evEstimate) ui.selectedChargerId = null;
        ui.quoteStale = false;
      }
    }

    const opFacId = ui.context.operatorFacility ? ui.context.operatorFacility.id : null;
    ui.operatorData = opFacId ? await adapter.listFacilityServiceOrders(opFacId) : { ok: false, code: 'UNAUTHORIZED_ROLE' };
    ui.operatorEvData = opFacId ? await adapter.listFacilityEvOperations(opFacId) : { ok: false, code: 'UNAUTHORIZED_ROLE' };
    ui.metricsData = await adapter.getPilotMetrics(null);
    render();
  }

  // ===========================================================================
  // Header & Bottom Nav
  // ===========================================================================

  function renderHeader() {
    const actor = ui.context && ui.context.actor;
    const opFac = ui.context && ui.context.operatorFacility;

    return `
      <div class="concept-bar">
        <strong>${esc(t('conceptLeft'))}${ui.context.evPilotEnabled ? ' · EV PILOT' : ''}</strong>
        <span>${esc(t('conceptRight'))}</span>
      </div>
      <header class="app-header">
        <div class="header-left">
          <div class="brand" aria-label="parkFinder">
            <span class="brand-logo"><svg aria-hidden="true" viewBox="0 0 32 32"><use href="#brandicon"/></svg></span>
            <span>park<em>Finder</em></span>
          </div>
          <span class="role-pill">${esc(t('moduleTag'))}</span>
        </div>

        <nav class="main-nav" aria-label="Navegación Add-ons y EV">
          <button type="button" data-action="nav" data-tab="driver" class="${ui.tab === 'driver' ? 'active' : ''}">
            ${ic('ic-spark', 'icon-sm')} ${esc(t('navDriver'))}
          </button>
          <button type="button" data-action="nav" data-tab="operator" class="${ui.tab === 'operator' ? 'active' : ''}">
            ${ic('ic-clipboard', 'icon-sm')} ${esc(t('navOperator'))}
          </button>
          <button type="button" data-action="nav" data-tab="metrics" class="${ui.tab === 'metrics' ? 'active' : ''}">
            ${ic('ic-chart', 'icon-sm')} ${esc(t('navMetrics'))}
          </button>
        </nav>

        <div class="header-right">
          <button type="button" class="actor-chip" id="btn-sim-actor" data-action="open-sim" title="${esc(t('openSimControl'))}">
            ${ic('ic-shield', 'icon-sm')}
            <span>${opFac ? esc(opFac.name) : esc(actor ? actor.fullName : '')}</span>
          </button>
          <button type="button" class="icon-btn" id="btn-theme" data-action="toggle-theme" aria-label="${esc(t('toggleTheme'))}">
            ${ic(ui.dark ? 'ic-sun' : 'ic-moon')}
          </button>
          <button type="button" class="icon-btn" id="btn-lang" data-action="toggle-lang" aria-label="${esc(t('toggleLang'))}" style="font-weight:700;font-size:13px">
            ${ui.lang.toUpperCase()}
          </button>
        </div>
      </header>
    `;
  }

  function renderBottomNav() {
    return `
      <nav class="bottom-nav" aria-label="${ui.lang === 'en' ? 'Mobile navigation' : 'Navegación móvil'}">
        <button type="button" data-action="nav" data-tab="driver" class="${ui.tab === 'driver' ? 'active' : ''}">
          ${ic('ic-spark')}<span>${esc(t('navDriver'))}</span>
        </button>
        <button type="button" data-action="nav" data-tab="operator" class="${ui.tab === 'operator' ? 'active' : ''}">
          ${ic('ic-clipboard')}<span>${esc(t('navOperator'))}</span>
        </button>
        <button type="button" data-action="nav" data-tab="metrics" class="${ui.tab === 'metrics' ? 'active' : ''}">
          ${ic('ic-chart')}<span>${esc(t('navMetrics'))}</span>
        </button>
        <button type="button" data-action="open-sim">
          ${ic('ic-sliders')}<span>QA Sim</span>
        </button>
      </nav>
    `;
  }

  // ===========================================================================
  // View 1: Driver Optional Checkout (Cleaning Add-ons + ParkFinder EV Pilot)
  // ===========================================================================

  function renderEvDriverSection() {
    if (!ui.context.evPilotEnabled) {
      return `
        <section class="panel" id="ev-disabled-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <h2>${ic('ic-bolt', 'icon-sm')} ${esc(t('evSectionTitle'))}</h2>
            <span class="badge badge-neutral">${esc(t('plannedBadge'))}</span>
          </div>
          <p class="small muted" style="margin-top:6px">${esc(t('evPilotDisabledNotice'))}</p>
        </section>
      `;
    }

    const chargers = (ui.chargersData && ui.chargersData.chargers) || [];
    const profile = Catalog.getVehicleProfile(ui.vehicleProfileKey);
    const evEst = ui.quote && ui.quote.evEstimate;

    return `
      <section class="panel" id="ev-driver-panel" aria-labelledby="ev-section-heading">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <h2 id="ev-section-heading" style="display:flex;align-items:center;gap:7px">
              ${ic('ic-bolt', 'icon-sm')} ${esc(t('evSectionTitle'))}
            </h2>
            <p class="small muted">${esc(t('evSectionSubtitle'))}</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span class="badge badge-soft">${esc(t('evPilotBadge'))}</span>
            ${profile ? `<span class="badge badge-sim">${esc(t('pt_' + profile.powertrain))}${profile.connectorType ? ` · ${profile.connectorType.toUpperCase()}` : ''}</span>` : ''}
          </div>
        </div>

        ${chargers.length === 0 ? `
          <div class="banner" id="no-chargers-banner" style="background:var(--panel-subtle)">
            <span>${esc(t('evNoChargersInGarage'))}</span>
          </div>
        ` : `
          <div class="charger-grid">
            ${chargers.map((ch) => {
              const elig = ch.eligibility;
              const isSelected = ui.selectedChargerId === ch.id;
              return `
                <article class="charger-card ${isSelected ? 'selected' : ''} ${!elig.eligible ? 'disabled' : ''}" data-charger-id="${esc(ch.id)}">
                  <div class="service-info">
                    <div class="service-top">
                      <strong class="mono">${esc(ch.id)}</strong>
                      <span class="badge badge-sim">${esc(t('evLinkedBay'))} ${esc(ch.linkedBayLabel)}</span>
                      <span class="badge badge-info">${esc(ch.connectorType.toUpperCase())} · ${esc(ch.currentType)} · ${ch.nominalKw} kW</span>
                      ${evStatusBadge(elig.reasonCode === 'CHARGER_INTERVAL_CONFLICT' ? 'reserved' : ch.liveStatus)}
                    </div>
                    <div class="service-meta tabular">
                      <span><strong>${esc(I18n.formatArs(ch.pricePerKwhArs, ui.lang))}/kWh</strong> + ${esc(I18n.formatArs(ch.sessionFeeArs, ui.lang))}</span>
                      ${elig.eligible && elig.estimate ? `<span>~${elig.estimate.estimatedKwh} kWh · ${esc(I18n.formatDuration(elig.estimate.estimatedChargeMinutes, ui.lang))}</span>` : ''}
                    </div>
                    ${!elig.eligible ? `<p class="micro" style="color:var(--danger-ink);font-weight:700;margin-top:6px">${esc(t('evElig_' + elig.reasonCode))}</p>` : ''}
                  </div>
                  <div class="service-action">
                    <span class="service-price tabular">${elig.eligible && elig.estimate ? esc(I18n.formatArs(elig.estimate.estimatedCostArs, ui.lang)) : '—'}</span>
                    <button
                      type="button"
                      class="${isSelected ? 'btn-outline' : 'btn-primary'} btn-sm"
                      data-action="toggle-charger"
                      data-charger-id="${esc(ch.id)}"
                      ${!elig.eligible && !isSelected ? 'disabled' : ''}
                    >
                      ${!elig.eligible && !isSelected ? esc(t('incompatibleBtn')) : isSelected ? esc(t('evRemoveChargerBtn')) : esc(t('evSelectChargerBtn'))}
                    </button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        `}

        ${evEst ? `
          <div class="ev-estimator" id="ev-estimator-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <h3>${esc(t('evEstimatorTitle'))}</h3>
              <span class="badge badge-sim mono">${esc(evEst.chargerId)} · ${esc(evEst.linkedBayLabel)}</span>
            </div>
            <div class="ev-estimator-grid tabular">
              <div class="ev-metric-pill">
                <span class="label">${esc(t('evEstEnergy'))}</span>
                <strong>${evEst.estimatedKwh} kWh</strong>
              </div>
              <div class="ev-metric-pill">
                <span class="label">${esc(t('evEstTime'))}</span>
                <strong>${esc(I18n.formatDuration(evEst.estimatedChargeMinutes, ui.lang))}</strong>
              </div>
              <div class="ev-metric-pill">
                <span class="label">${esc(t('evEstSoc'))}</span>
                <strong>${evEst.startSocPct}% → ${evEst.estimatedEndSocPct}%</strong>
              </div>
              <div class="ev-metric-pill">
                <span class="label">${esc(t('evEstPower'))}</span>
                <strong>${evEst.effectiveKw} kW</strong>
              </div>
            </div>
            <p class="micro muted"><strong>${esc(t('evAssumptionsTitle'))}</strong> ${esc(t('evAssumptionsBody'))}</p>
          </div>
        ` : ''}
      </section>
    `;
  }

  function renderDriverView() {
    if (ui.integrationError) return '<section class="panel"><h1>' + esc(ui.lang === 'en' ? 'Services unavailable for this booking' : 'Servicios no disponibles para esta reserva') + '</h1><p>' + esc(ui.integrationError) + '</p></section>';

    const cat = ui.catalogData;
    const quote = ui.quote;
    const hasCleaning = quote && quote.selectedItems.length > 0;
    const hasEv = Boolean(quote && quote.evEstimate);
    const hasAnyAddon = hasCleaning || hasEv;
    const facilitiesList = ui.filterEvGaragesOnly
      ? ui.context.facilities.filter((f) => f.hasEvChargers)
      : ui.context.facilities;

    const consentText = quote && quote.requiresAccessConsent && quote.requiresMovementConsent
      ? t('consentTextAccessAndMove')
      : quote && quote.requiresMovementConsent
        ? t('consentTextMoveOnly')
        : t('consentTextAccessOnly');

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(t('driverKicker'))}</div>
            <h1>${esc(t('driverTitle'))}</h1>
            <p class="small muted">${esc(t('driverSubtitle'))}</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${ui.context.evPilotEnabled ? `<span class="badge badge-soft">${esc(t('evPilotBadge'))}</span>` : ''}
            <span class="badge badge-sim">${esc(t('simChip'))}</span>
          </div>
        </div>

        <div class="checkout-grid">
          <div>
            <!-- Scenario Selector with EV Garage Filter, Powertrain & Arrival Interval -->
            <section class="panel">
              <h2>${esc(t('scenarioPanelTitle'))}</h2>
              <div class="scenario-grid">
                <label class="field-label">${esc(t('scenarioGarageLabel'))}
                  <select id="sel-facility">
                    ${facilitiesList.map((f) => `
                      <option value="${esc(f.id)}" ${f.id === ui.facilityId ? 'selected' : ''}>${esc(f.name)}${f.hasEvChargers ? ` (${f.operationalChargerCount} EV)` : ''}</option>
                    `).join('')}
                  </select>
                </label>
                <label class="field-label">${esc(t('scenarioVehicleLabel'))}
                  <select id="sel-vehicle">
                    ${['car', 'suv', 'van', 'motorcycle'].map((v) => `
                      <option value="${v}" ${v === ui.vehicleType ? 'selected' : ''}>${esc(t('veh_' + v))}</option>
                    `).join('')}
                  </select>
                </label>
                <label class="field-label">${esc(t('scenarioDurationLabel'))}
                  <select id="sel-duration">
                    ${[45, 60, 90, 120, 180, 240].map((m) => `
                      <option value="${m}" ${m === ui.stayDurationMinutes ? 'selected' : ''}>${esc(I18n.formatDuration(m, ui.lang))}</option>
                    `).join('')}
                  </select>
                </label>
              </div>

              <div class="ev-scenario-row">
                <label class="field-label">${esc(t('evProfileLabel'))}
                  <select id="sel-ev-profile">
                    ${Object.keys(Catalog.VEHICLE_PROFILES).map((k) => `
                      <option value="${esc(k)}" ${k === ui.vehicleProfileKey ? 'selected' : ''}>${esc(t('prof_' + k))}</option>
                    `).join('')}
                  </select>
                </label>
                <label class="field-label">${esc(t('evArrivalLabel'))}
                  <select id="sel-arrival">
                    ${[
                      ['2026-11-30T10:00:00-03:00', '30 nov · 10:00 ART'],
                      ['2026-11-30T11:30:00-03:00', '30 nov · 11:30 ART'],
                      ['2026-11-30T13:00:00-03:00', '30 nov · 13:00 ART'],
                      ['2026-11-30T15:00:00-03:00', '30 nov · 15:00 ART']
                    ].map(([iso, lbl]) => `
                      <option value="${esc(iso)}" ${iso === ui.startsAtIso ? 'selected' : ''}>${esc(lbl)}</option>
                    `).join('')}
                  </select>
                </label>
              </div>

              <div class="ev-toolbar">
                <label class="toggle-inline">
                  <input type="checkbox" id="chk-ev-only-garages" ${ui.filterEvGaragesOnly ? 'checked' : ''}>
                  <span>${esc(t('evFilterOnlyChargers'))}</span>
                </label>
                <label class="toggle-inline">
                  <input type="checkbox" id="chk-ev-pilot-toggle" ${ui.context.evPilotEnabled ? 'checked' : ''}>
                  <span class="small muted">${esc(t('evPilotToggleLabel'))}</span>
                </label>
              </div>
            </section>

            <!-- ParkFinder EV Section (Optional Pilot) -->
            ${renderEvDriverSection()}

            <!-- Existing 3 Cleaning Add-ons Section (Preserved 100%) -->
            <section class="panel" aria-labelledby="addons-heading">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <div>
                  <h2 id="addons-heading">${esc(t('addonsSectionTitle'))}</h2>
                  <p class="small muted">${esc(t('addonsSectionSubtitle'))}</p>
                </div>
                <span class="badge badge-neutral">${esc(t('optionalTag'))}</span>
              </div>

              ${ui.overlapNotice ? `
                <div class="banner banner-soft" id="overlap-notice" role="status">
                  <div>
                    <strong>${esc(t('overlapReplacedBanner'))}</strong>
                    ${esc(ui.overlapNotice === 'full_replaced_sub' ? t('overlapFullReplacedSub') : t('overlapSubReplacedFull'))}
                  </div>
                </div>
              ` : ''}

              ${cat.activeCatalog.length === 0 ? `
                <div class="banner" id="no-services-banner" style="background:var(--panel-subtle)">
                  <span>${esc(t('noServicesInGarage'))}</span>
                </div>
              ` : `
                <div class="service-list">
                  ${cat.activeCatalog.map((item) => {
                    const code = item.serviceCode;
                    const elig = item.eligibility;
                    const isSelected = ui.selectedCodes.indexOf(code) !== -1;
                    return `
                      <article class="service-card ${isSelected ? 'selected' : ''} ${!elig.eligible ? 'disabled' : ''}" data-service-code="${esc(code)}">
                        <div class="service-info">
                          <div class="service-top">
                            <h3>${esc(t('svc_' + code + '_name'))}</h3>
                            ${isSelected ? `<span class="badge badge-soft">${esc(t('selectedBadge'))}</span>` : ''}
                            ${item.blueprint.components.map((c) => `<span class="badge badge-sim">${esc(t('comp_' + c))}</span>`).join('')}
                          </div>
                          <p class="small muted">${esc(t('svc_' + code + '_desc'))}</p>
                          <p class="micro muted" style="margin-top:4px">${esc(t(item.blueprint.conditionsKey))}</p>
                          <div class="service-meta tabular">
                            <span>${esc(t('durationPrefix'))}: <strong>${esc(I18n.formatDuration(elig.durationMin, ui.lang))}</strong></span>
                            <span>${esc(t('minStayPrefix'))}: <strong>${esc(I18n.formatDuration(elig.requiredStayMin, ui.lang))}</strong></span>
                            <span>${elig.availableSlots > 0 ? `${elig.availableSlots} ${esc(t('availableSlotsLabel'))}` : esc(t('noSlotsLabel'))}</span>
                          </div>
                          ${!elig.eligible ? `<p class="micro" style="color:var(--danger-ink);font-weight:700;margin-top:6px">${esc(t('elig_' + elig.reasonCode))}</p>` : ''}
                        </div>
                        <div class="service-action">
                          <span class="service-price tabular">${esc(I18n.formatArs(elig.priceArs, ui.lang))}</span>
                          <button
                            type="button"
                            class="${isSelected ? 'btn-outline' : 'btn-primary'} btn-sm"
                            data-action="toggle-service"
                            data-code="${esc(code)}"
                            ${!elig.eligible && !isSelected ? 'disabled' : ''}
                          >
                            ${!elig.eligible && !isSelected ? esc(t('incompatibleBtn')) : isSelected ? esc(t('removeBtn')) : esc(t('addBtn'))}
                          </button>
                        </div>
                      </article>
                    `;
                  }).join('')}
                </div>
              `}

              ${hasCleaning ? `
                <div class="consent-box" id="consent-box">
                  <strong class="small">${esc(t('consentTitle'))}</strong>
                  <label class="consent-check">
                    <input type="checkbox" id="chk-consent" ${ui.consentGranted ? 'checked' : ''}>
                    <span class="small">${esc(consentText)}</span>
                  </label>
                </div>
              ` : ''}

              <details class="roadmap-box" id="v31-roadmap-details">
                <summary>${esc(t('v31RoadmapSummary'))}</summary>
                <p class="micro muted" style="margin-bottom:10px">${esc(t('v31RoadmapNote'))}</p>
                <div class="v31-grid">
                  ${cat.plannedV31.map((bp) => `
                    <div class="v31-card" data-planned-code="${esc(bp.code)}">
                      <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px">
                        <strong class="small">${esc(t('svc_' + bp.code + '_name'))}</strong>
                        <span class="badge ${bp.code === 'ev_charging' && ui.context.evPilotEnabled ? 'badge-soft' : 'badge-neutral'} micro">
                          ${esc(bp.code === 'ev_charging' && ui.context.evPilotEnabled ? t('evPilotBadge') : t('plannedBadge'))}
                        </span>
                      </div>
                      <p class="micro muted">${esc(t('svc_' + bp.code + '_desc'))}</p>
                      <p class="micro mono muted" style="margin-top:5px">pool: ${esc(bp.resourcePoolType)} · ${esc(bp.decisionRef)}</p>
                    </div>
                  `).join('')}
                </div>
              </details>
            </section>
          </div>

          <!-- Right Column: Itemized Versioned Quote & Confirmation -->
          <div>
            <section class="panel" aria-labelledby="summary-heading">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                <h2 id="summary-heading">${esc(t('summaryTitle'))}</h2>
                <span class="badge badge-sim mono">${esc(quote.quoteId)}</span>
              </div>

              <div class="summary-total">
                <span class="small muted">${esc(t('grandTotalLabel'))}</span>
                <span class="amount tabular" id="quote-grand-total">${esc(I18n.formatArs(quote.grandTotalArs, ui.lang))}</span>
              </div>

              <div class="summary-divider"></div>

              <div class="summary-row">
                <span>${esc(t('parkingSubtotalLabel'))} (${esc(I18n.formatDuration(ui.stayDurationMinutes, ui.lang))})</span>
                <strong class="tabular" id="quote-parking-subtotal">${esc(I18n.formatArs(quote.parkingSubtotalArs, ui.lang))}</strong>
              </div>

              ${hasEv ? `
                <div class="summary-row" id="quote-ev-row">
                  <span>
                    ${esc(t('evSubtotalLabel'))}
                    <span class="micro muted">(${esc(quote.evEstimate.chargerId)} · ${esc(quote.evEstimate.linkedBayLabel)} · ~${quote.evEstimate.estimatedKwh} kWh)</span>
                  </span>
                  <strong class="tabular">${esc(I18n.formatArs(quote.evChargingSubtotalArs, ui.lang))}</strong>
                </div>
              ` : ''}

              ${hasCleaning ? quote.selectedItems.map((item) => `
                <div class="summary-row">
                  <span>${esc(t('svc_' + item.serviceCode + '_name'))} <span class="micro muted">(${esc(I18n.formatDuration(item.durationMin, ui.lang))})</span></span>
                  <strong class="tabular">${esc(I18n.formatArs(item.priceArs, ui.lang))}</strong>
                </div>
              `).join('') : ''}

              ${!hasAnyAddon ? `<p class="micro muted" id="parking-only-note" style="padding:6px 0">${esc(t('noAddonsSelectedNote'))}</p>` : ''}

              <div class="summary-divider"></div>

              <span class="field-label">${esc(t('scenarioPaymentLabel'))}</span>
              <label class="payment-choice">
                <input type="radio" name="pay_method" value="pay_at_garage" ${ui.paymentMethod === 'pay_at_garage' ? 'checked' : ''}>
                <span><strong>${esc(t('payOptGarage'))}</strong></span>
              </label>
              <label class="payment-choice">
                <input type="radio" name="pay_method" value="demo_simulated" ${ui.paymentMethod === 'demo_simulated' ? 'checked' : ''}>
                <span><strong>${esc(t('payOptDemo'))}</strong></span>
              </label>
              <p class="micro muted" style="margin-top:8px">${esc(t('mpDisabledNotice'))}</p>

              ${ui.quoteStale ? `
                <div class="banner banner-warn" id="revalidation-banner" role="status">
                  <div>
                    <strong>${esc(t('revalidationTitle'))}</strong>
                    <p class="micro" style="margin-top:2px">${esc(t('revalidationBody'))}</p>
                  </div>
                  <button type="button" class="btn-outline btn-sm" id="btn-revalidate" data-action="revalidate-quote">${esc(t('revalidateBtn'))}</button>
                </div>
              ` : ''}

              ${ui.slotContention ? `
                <div class="banner banner-danger" id="slot-contention-banner" role="alert">
                  <div>
                    <strong>${esc(t('slotContentionTitle'))}</strong>
                    <p class="micro" style="margin-top:2px">${esc(t('slotContentionBody'))}</p>
                  </div>
                  <button type="button" class="btn-primary btn-sm" id="btn-accept-parking-only" data-action="accept-parking-only">${esc(t('acceptParkingOnlyBtn'))}</button>
                </div>
              ` : ''}

              <p id="confirm-error" class="banner banner-danger" role="alert" hidden></p>

              <button
                type="button"
                class="btn-primary"
                id="btn-confirm-booking"
                data-action="confirm-booking"
                style="width:100%;margin-top:14px"
                ${ui.quoteStale || ui.slotContention ? 'disabled' : ''}
              >
                ${ic('ic-check', 'icon-sm')}
                ${hasAnyAddon ? esc(t('confirmBookingBtn')) : esc(t('confirmParkingOnlyBtn'))}
              </button>

              ${hasCleaning ? `
                <button type="button" class="btn-outline btn-sm" id="btn-sim-slot-loss" data-action="sim-slot-loss" style="width:100%;margin-top:8px">
                  ${esc(t('simulateSlotLossBtn'))}
                </button>
              ` : ''}
            </section>
          </div>
        </div>

        <!-- Session Bookings (Cleaning + EV Sessions + Partial Cancellation) -->
        <section class="panel" style="margin-top:18px">
          <h2>${esc(t('recentBookingsTitle'))}</h2>
          <div class="order-list" style="margin-top:12px">
            ${ui.sessionBookings.slice(0, 6).map((b) => `
              <article class="order-card" data-booking-id="${esc(b.id)}">
                <div class="order-head">
                  <div>
                    <strong class="mono">${esc(b.bookingCode)}</strong>
                    <span class="badge ${b.bookingStatus === 'cancelled' ? 'badge-danger' : 'badge-soft'}" style="margin-left:6px">${esc(b.bookingStatus)}</span>
                    <span class="badge badge-sim" style="margin-left:4px">${esc(b.quoteId)}</span>
                    ${b.linkedBayLabel ? `<span class="badge badge-info" style="margin-left:4px">${esc(t('evLinkedBay'))} ${esc(b.linkedBayLabel)}</span>` : ''}
                    <p class="micro muted" style="margin-top:4px">${esc(t('veh_' + b.vehicleType))} · ${esc(I18n.formatDuration(b.stayDurationMinutes, ui.lang))} · ${esc(t('parkingSubtotalLabel'))} ${esc(I18n.formatArs(b.parkingSubtotalArs, ui.lang))} + ${esc(t('addonsSubtotalLabel'))} ${esc(I18n.formatArs(b.addonsSubtotalArs, ui.lang))} = <strong>${esc(I18n.formatArs(b.grandTotalArs, ui.lang))}</strong></p>
                  </div>
                  ${b.bookingStatus !== 'cancelled' ? `
                    <button type="button" class="btn-danger-outline btn-sm" data-action="cancel-booking" data-id="${esc(b.id)}">${esc(t('cancelWholeBookingBtn'))}</button>
                  ` : ''}
                </div>
                ${b.bookingStatus === 'cancelled' ? `<p class="micro" style="color:var(--danger-ink)">${esc(t('bookingCancelledNote'))}</p>` : ''}
                ${ui.context.evPilotEnabled && b.evSessions && b.evSessions.length ? b.evSessions.map((s) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;background:var(--panel-subtle);border-radius:8px;margin-top:6px" data-ev-session-row="${esc(s.id)}">
                    <div class="small">
                      <strong class="mono">${esc(s.sessionCode)}</strong> · ⚡ ${esc(s.chargerId)} (${esc(s.linkedBayLabel)} · ${s.connectorType.toUpperCase()} ${s.nominalKw} kW · ${s.deliveredKwh != null ? s.deliveredKwh : s.estimatedKwh} kWh est. · ${esc(I18n.formatArs(s.lockedEstimatedCostArs, ui.lang))}) ${evStatusBadge(s.status)}
                    </div>
                    ${b.bookingStatus !== 'cancelled' && s.status === 'reserved' ? `
                      <button type="button" class="btn-outline btn-sm" data-action="cancel-ev-only" data-id="${esc(s.id)}">${esc(t('cancelEvOnlyBtn'))}</button>
                    ` : ''}
                  </div>
                `).join('') : ''}
                ${b.orders && b.orders.length ? b.orders.map((o) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;background:var(--panel-subtle);border-radius:8px;margin-top:6px">
                    <div class="small">
                      <strong class="mono">${esc(o.orderCode)}</strong> · ${esc(t('svc_' + o.serviceCode + '_name'))} (${esc(I18n.formatArs(o.priceArs, ui.lang))}) ${orderStatusBadge(o.status)}
                    </div>
                    ${b.bookingStatus !== 'cancelled' && o.status !== 'cancelled' && o.status !== 'completed' ? `
                      <button type="button" class="btn-outline btn-sm" data-action="cancel-service-only" data-id="${esc(o.id)}">${esc(t('cancelServiceOnlyBtn'))}</button>
                    ` : ''}
                  </div>
                `).join('') : ''}
              </article>
            `).join('')}
          </div>
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // View 2: Operator Fulfillment (Cleaning Services + EV Chargers Fleet)
  // ===========================================================================

  function renderOperatorView() {
    if (!ui.operatorData || !ui.operatorData.ok) {
      return `
        <main class="shell">
          <section class="panel" style="max-width:580px;margin:32px auto;text-align:center;padding:28px" role="alert">
            <h1>${esc(t('opAccessDeniedTitle'))}</h1>
            <p class="muted small" style="margin:12px 0 18px">${esc(t('opAccessDeniedBody'))}</p>
            <button type="button" class="btn-primary" id="btn-restore-op" data-action="restore-operator">${esc(t('restoreOperatorBtn'))}</button>
          </section>
        </main>
      `;
    }

    const fac = ui.operatorData.facility;
    const allOrders = ui.operatorData.orders || [];
    const filtered = allOrders.filter((o) => {
      if (ui.opFilter === 'active') return ['requested', 'assigned', 'in_progress'].indexOf(o.status) !== -1;
      if (ui.opFilter === 'completed') return o.status === 'completed';
      if (ui.opFilter === 'issues') return ['delayed', 'incomplete', 'cancelled'].indexOf(o.status) !== -1;
      return true;
    });

    const evChargers = (ui.operatorEvData && ui.operatorEvData.ok && ui.operatorEvData.chargers) || [];
    const evSessions = (ui.operatorEvData && ui.operatorEvData.ok && ui.operatorEvData.sessions) || [];

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(t('opKicker'))} · ${esc(fac.name)}</div>
            <h1>${esc(t('opTitle'))}</h1>
            <p class="small muted">${esc(t('opSubtitle'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-outline" id="btn-config-catalog" data-action="open-catalog-config">
              ${ic('ic-sliders', 'icon-sm')} ${esc(t('configCatalogBtn'))}
            </button>
          </div>
        </div>

        <!-- Operator EV Fleet & Charging Sessions Section -->
        ${ui.context.evPilotEnabled ? `
          <section class="panel" id="op-ev-fleet-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <h2 style="display:flex;align-items:center;gap:6px">${ic('ic-bolt', 'icon-sm')} ${esc(t('opEvFleetTitle'))}</h2>
                <p class="small muted">${esc(t('opEvFleetSub'))}</p>
              </div>
              <span class="badge badge-soft">${esc(t('evPilotBadge'))}</span>
            </div>

            <div class="fleet-grid">
              ${evChargers.map((ch) => `
                <article class="order-card" data-op-charger="${esc(ch.id)}">
                  <div class="order-head">
                    <div>
                      <strong class="mono">${esc(ch.id)}</strong>
                      <span class="badge badge-sim" style="margin-left:5px">${esc(ch.linkedBayLabel)}</span>
                      ${evStatusBadge(ch.liveStatus)}
                      <p class="micro muted" style="margin-top:4px">${ch.connectorType.toUpperCase()} (${ch.currentType}) · ${ch.nominalKw} kW · ${esc(I18n.formatArs(ch.pricePerKwhArs, ui.lang))}/kWh</p>
                      ${ch.outOfServiceReason ? `<p class="micro" style="color:var(--danger-ink);margin-top:4px">${esc(ch.outOfServiceReason)}</p>` : ''}
                    </div>
                  </div>
                  <div class="row-actions">
                    ${ch.operationalStatus === 'available'
                      ? `<button type="button" class="btn-danger-outline btn-sm" data-action="toggle-charger-oos" data-id="${esc(ch.id)}" data-next="out_of_service">${esc(t('opEvDisableBtn'))}</button>`
                      : `<button type="button" class="btn-primary btn-sm" data-action="toggle-charger-oos" data-id="${esc(ch.id)}" data-next="available">${esc(t('opEvEnableBtn'))}</button>`}
                    <button type="button" class="btn-outline btn-sm" data-action="open-ev-incident" data-charger="${esc(ch.id)}" data-session="">${ic('ic-alert', 'icon-sm')} ${esc(t('opEvLogIncBtn'))}</button>
                  </div>
                </article>
              `).join('')}
            </div>

            <h3 style="margin-top:16px;margin-bottom:10px">${esc(t('opEvSessionsTitle'))}</h3>
            <div class="order-list">
              ${evSessions.map((s) => `
                <article class="order-card" data-op-ev-session="${esc(s.id)}">
                  <div class="order-head">
                    <div>
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                        <strong class="mono">${esc(s.sessionCode)}</strong>
                        ${evStatusBadge(s.status)}
                        <span class="badge badge-sim mono">${esc(s.chargerId)} · ${esc(s.linkedBayLabel)}</span>
                        <span class="badge badge-sim mono">${esc(s.bookingCode)}</span>
                      </div>
                      <p class="small">${esc(s.driverName)} (${esc(s.plate)}) · ${s.connectorType.toUpperCase()} ${s.nominalKw} kW · <strong>${s.deliveredKwh != null ? s.deliveredKwh : s.estimatedKwh} kWh est.</strong> · ${esc(I18n.formatArs(s.lockedEstimatedCostArs, ui.lang))}</p>
                      ${s.interruptionReason ? `<p class="micro" style="color:var(--warn-ink);margin-top:4px">${esc(s.interruptionReason)}</p>` : ''}
                    </div>
                  </div>
                  <div class="row-actions">
                    ${s.status === 'reserved' ? `<button type="button" class="btn-primary btn-sm" data-action="ev-start" data-id="${esc(s.id)}">${esc(t('opEvStartBtn'))}</button>` : ''}
                    ${s.status === 'charging' ? `<button type="button" class="btn-primary btn-sm" data-action="ev-complete" data-id="${esc(s.id)}">${esc(t('opEvCompleteBtn'))}</button>` : ''}
                    ${s.status === 'charging' ? `<button type="button" class="btn-danger-outline btn-sm" data-action="open-ev-interrupt" data-id="${esc(s.id)}">${esc(t('opEvInterruptBtn'))}</button>` : ''}
                    <button type="button" class="btn-outline btn-sm" data-action="open-ev-incident" data-charger="${esc(s.chargerId)}" data-session="${esc(s.id)}">${ic('ic-alert', 'icon-sm')} ${esc(t('opEvLogIncBtn'))}</button>
                  </div>
                </article>
              `).join('')}
            </div>
          </section>
        ` : ''}

        <!-- Preserved Cleaning Services Fulfillment Panel -->
        <section class="panel" style="margin-top:16px">
          <div class="filter-tabs">
            ${[
              ['all', t('opFilterAll'), allOrders.length],
              ['active', t('opFilterActive'), allOrders.filter((o) => ['requested', 'assigned', 'in_progress'].indexOf(o.status) !== -1).length],
              ['completed', t('opFilterCompleted'), allOrders.filter((o) => o.status === 'completed').length],
              ['issues', t('opFilterIssues'), allOrders.filter((o) => ['delayed', 'incomplete', 'cancelled'].indexOf(o.status) !== -1).length]
            ].map(([val, label, cnt]) => `
              <button type="button" class="filter-tab ${ui.opFilter === val ? 'active' : ''}" data-action="op-filter" data-val="${val}">
                ${esc(label)} (${cnt})
              </button>
            `).join('')}
          </div>

          ${filtered.length === 0 ? `<p class="muted small">${esc(t('noOrdersMsg'))}</p>` : `
            <div class="order-list">
              ${filtered.map((o) => `
                <article class="order-card" data-order-id="${esc(o.id)}">
                  <div class="order-head">
                    <div>
                      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:4px">
                        <strong class="mono">${esc(o.orderCode)}</strong>
                        ${orderStatusBadge(o.status)}
                        <span class="badge ${o.consentGranted ? 'badge-soft' : 'badge-danger'}">
                          ${esc(o.consentGranted ? t('consentVerifiedBadge') : t('consentMissingBadge'))}
                        </span>
                        <span class="badge badge-sim mono">${esc(o.bookingCode)}</span>
                      </div>
                      <h3>${esc(t('svc_' + o.serviceCode + '_name'))} · <span class="tabular">${esc(I18n.formatArs(o.priceArs, ui.lang))}</span></h3>
                      <p class="micro muted">${esc(o.driverName)} · ${esc(o.plate)} · ${esc(I18n.formatDuration(o.durationMin, ui.lang))}</p>
                    </div>
                  </div>
                  ${!o.consentGranted ? `<p class="micro" style="color:var(--danger-ink);font-weight:650">${esc(t('opNoConsentError'))}</p>` : ''}
                  <div class="row-actions">
                    ${o.status === 'requested' ? `<button type="button" class="btn-outline btn-sm" data-action="order-status" data-id="${esc(o.id)}" data-next="assigned">${esc(t('actAssign'))}</button>` : ''}
                    ${o.status === 'assigned' ? `<button type="button" class="btn-primary btn-sm" data-action="order-status" data-id="${esc(o.id)}" data-next="in_progress" ${!o.consentGranted ? 'disabled' : ''}>${esc(t('actStart'))}</button>` : ''}
                    ${(o.status === 'in_progress' || o.status === 'delayed') ? `<button type="button" class="btn-primary btn-sm" data-action="order-status" data-id="${esc(o.id)}" data-next="completed">${esc(t('actComplete'))}</button>` : ''}
                    ${(o.status === 'assigned' || o.status === 'in_progress') ? `<button type="button" class="btn-outline btn-sm" data-action="order-status" data-id="${esc(o.id)}" data-next="delayed">${esc(t('actDelay'))}</button>` : ''}
                    ${(o.status === 'in_progress' || o.status === 'delayed') ? `<button type="button" class="btn-danger-outline btn-sm" data-action="order-status" data-id="${esc(o.id)}" data-next="incomplete">${esc(t('actIncomplete'))}</button>` : ''}
                    <button type="button" class="btn-outline btn-sm" data-action="open-svc-incident" data-id="${esc(o.id)}">${ic('ic-alert', 'icon-sm')} ${esc(t('actLogIncident'))}</button>
                  </div>
                </article>
              `).join('')}
            </div>
          `}
        </section>
      </main>
    `;
  }

  // ===========================================================================
  // View 3: Synthetic Pilot Metrics (Cleaning + EV Charger Utilization)
  // ===========================================================================

  function fmtPct(v) { return v === null || v === undefined ? t('notAvailable') : `${v}%`; }

  function renderMetricsView() {
    const m = ui.metricsData.metrics;
    const d = m.denominators;
    const ev = ui.metricsData.evMetrics;
    const planned = ui.metricsData.plannedV31;

    return `
      <main class="shell">
        <div class="page-head">
          <div>
            <div class="kicker">${esc(t('metricsKicker'))}</div>
            <h1>${esc(t('metricsTitle'))}</h1>
            <p class="small muted">${esc(t('metricsSubtitle'))}</p>
          </div>
          <span class="badge badge-sim">${esc(t('syntheticTag'))}</span>
        </div>

        <div class="banner banner-soft" style="margin-top:0;margin-bottom:16px">
          <div>
            <strong>${esc(t('metricsDisclaimerTitle'))}</strong>
            <p class="small" style="margin-top:2px">${esc(t('metricsDisclaimerBody'))}</p>
          </div>
        </div>

        <section class="kpi-grid">
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiAttachRate'))}</span>
            <div class="kpi-num tabular" id="kpi-attach-rate">${esc(fmtPct(m.attachRatePct))}</div>
            <p class="micro muted">${d.bookingsWithService} / ${d.eligibleBookings} · ${esc(t('syntheticTag'))}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiIncrementalArs'))}</span>
            <div class="kpi-num tabular" style="font-size:22px" id="kpi-incremental-ars">${esc(I18n.formatArs(m.incrementalEstimatedArs, ui.lang))}</div>
            <p class="micro muted">${d.activeServiceOrders} orders · MP N/A (PF-D30)</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiOnTimeRate'))}</span>
            <div class="kpi-num tabular" id="kpi-ontime-rate">${esc(fmtPct(m.onTimeCompletionPct))}</div>
            <p class="micro muted">${d.onTimeCompletedOrders} / ${d.terminalServiceOrders}</p>
          </article>
          <article class="kpi-card">
            <span class="small muted">${esc(t('kpiIncidentRate'))}</span>
            <div class="kpi-num tabular" id="kpi-incident-rate">${esc(fmtPct(m.incidentRatePct))}</div>
            <p class="micro muted">${d.totalServiceIncidents} / ${d.activeServiceOrders}</p>
          </article>
        </section>

        <!-- EV Charger Utilization & Service Metrics -->
        <section class="panel" id="ev-metrics-section">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <h2>${ic('ic-bolt', 'icon-sm')} ${esc(t('kpiEvSectionTitle'))}</h2>
            <span class="badge badge-soft">${esc(t('evPilotBadge'))}</span>
          </div>
          <div class="kpi-grid" style="margin-bottom:0">
            <article class="kpi-card">
              <span class="small muted">${esc(t('kpiEvUtil'))}</span>
              <div class="kpi-num tabular" id="kpi-ev-util">${esc(fmtPct(ev.chargerUtilizationPct))}</div>
              <p class="micro muted">${ev.totalChargingHours}h / ${ev.operationalChargerHours}h (${ev.operationalChargers}/${ev.totalChargers} op.)</p>
            </article>
            <article class="kpi-card">
              <span class="small muted">${esc(t('kpiEvSessions'))}</span>
              <div class="kpi-num tabular" id="kpi-ev-sessions">${ev.totalActiveOrDoneSessions}</div>
              <p class="micro muted">${ev.completedCount} ok · ${ev.chargingNowCount} live · ${ev.interruptedCount} int.</p>
            </article>
            <article class="kpi-card">
              <span class="small muted">${esc(t('kpiEvKwh'))}</span>
              <div class="kpi-num tabular" style="font-size:24px" id="kpi-ev-kwh">${ev.totalEstimatedKwh} kWh</div>
              <p class="micro muted">${esc(I18n.formatArs(ev.estimatedEvRevenueArs, ui.lang))} est. · MP N/A</p>
            </article>
            <article class="kpi-card">
              <span class="small muted">${esc(t('kpiEvSuccess'))}</span>
              <div class="kpi-num tabular" id="kpi-ev-success">${esc(fmtPct(ev.completionSuccessPct))}</div>
              <p class="micro muted">${ev.completedCount} / ${ev.completedCount + ev.interruptedCount}</p>
            </article>
          </div>
        </section>

        <section class="panel" style="margin-top:16px">
          <h2>${esc(t('kpiOrdersBreakdown'))}</h2>
          <div class="service-list">
            ${Catalog.listImplementedBlueprints().map((bp) => {
              const row = m.byService[bp.code] || { count: 0, estimatedArs: 0 };
              return `
                <div class="summary-row" style="border-bottom:1px solid var(--line)">
                  <span><strong>${esc(t('svc_' + bp.code + '_name'))}</strong> <span class="micro muted">(${row.count})</span></span>
                  <strong class="tabular">${esc(I18n.formatArs(row.estimatedArs, ui.lang))}</strong>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel" style="margin-top:16px">
          <h2>${esc(t('extArchTitle'))}</h2>
          <div class="table-wrap" style="margin-top:10px">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${esc(t('extArchColService'))}</th>
                  <th>${esc(t('extArchColPool'))}</th>
                  <th>${esc(t('extArchColConsent'))}</th>
                  <th>${esc(t('extArchColPrereqs'))}</th>
                </tr>
              </thead>
              <tbody>
                ${planned.map((bp) => `
                  <tr>
                    <td>
                      <strong>${esc(t('svc_' + bp.code + '_name'))}</strong>
                      <div class="micro muted mono">${esc(bp.decisionRef)}</div>
                    </td>
                    <td class="mono micro">${esc(bp.resourcePoolType)}</td>
                    <td class="micro">${bp.code === 'ev_charging' ? esc(t('evPilotBadge')) : (bp.requiresVehicleAccessConsent || bp.requiresVehicleMovementConsent ? 'Required' : 'Optional / Scope')}</td>
                    <td class="micro mono muted">${esc(bp.futureCapabilities.join(', '))}</td>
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
  // Dialogs (Catalog Config, Service Incident, EV Interrupt, EV Incident, Sim)
  // ===========================================================================

  function openDialog(title, html) {
    ui.lastFocus = document.activeElement;
    const dlg = document.getElementById('addons-dialog');
    document.getElementById('addons-dialog-title').textContent = title;
    document.getElementById('addons-dialog-body').innerHTML = html;
    if (!dlg.open) dlg.showModal();
  }

  function closeDialog() {
    const dlg = document.getElementById('addons-dialog');
    if (dlg && dlg.open) dlg.close();
  }

  function openCatalogConfigModal() {
    const offerings = ui.operatorData.offerings || [];
    openDialog(t('catalogModalTitle'), `
      <p class="small muted">${esc(t('catalogModalDesc'))}</p>
      <form id="form-catalog-cfg">
        ${offerings.map((o) => `
          <div class="catalog-edit-card" data-cfg-code="${esc(o.serviceCode)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <strong>${esc(t('svc_' + o.serviceCode + '_name'))}</strong>
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px">
                <input type="checkbox" class="cfg-enabled" ${o.enabled ? 'checked' : ''} style="min-height:0;width:18px;height:18px;accent-color:var(--accent)">
                ${esc(t('cfgEnabledLabel'))}
              </label>
            </div>
            <div class="catalog-edit-grid">
              <label class="field-label">${esc(t('cfgPriceLabel'))}
                <input type="number" class="cfg-price" min="0" step="100" value="${o.priceArs}" required>
              </label>
              <label class="field-label">${esc(t('cfgDurationLabel'))}
                <input type="number" class="cfg-duration" min="10" step="5" value="${o.durationMin}" required>
              </label>
              <label class="field-label">${esc(t('cfgSlotsLabel'))}
                <input type="number" class="cfg-slots" min="0" max="20" value="${o.totalSlots}" required>
              </label>
            </div>
          </div>
        `).join('')}
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-save-catalog">${esc(t('saveCatalogBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-catalog-cfg').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const cards = [...document.querySelectorAll('.catalog-edit-card')];
      const payload = cards.map((card) => ({
        serviceCode: card.getAttribute('data-cfg-code'),
        enabled: card.querySelector('.cfg-enabled').checked,
        priceArs: Number(card.querySelector('.cfg-price').value),
        durationMin: Number(card.querySelector('.cfg-duration').value),
        totalSlots: Number(card.querySelector('.cfg-slots').value)
      }));
      const res = await adapter.updateFacilityServiceCatalog(ui.operatorData.facility.id, payload);
      if (res.ok) {
        closeDialog();
        showToast(t('saveCatalogBtn'));
        await refreshAll({ recalculateQuote: true });
      }
    });
  }

  function openServiceIncidentModal(orderId) {
    openDialog(t('incModalTitle'), `
      <form id="form-svc-inc">
        <label class="field-label">${esc(t('incTypeLabel'))}
          <select id="svc-inc-type">
            <option value="service_delay">${esc(t('incType_service_delay'))}</option>
            <option value="vehicle_damage_report">${esc(t('incType_vehicle_damage_report'))}</option>
            <option value="incomplete_service">${esc(t('incType_incomplete_service'))}</option>
            <option value="consent_missing_blocked">${esc(t('incType_consent_missing_blocked'))}</option>
          </select>
        </label>
        <label class="field-label" style="margin-top:12px">${esc(t('incSummaryLabel'))}
          <textarea id="svc-inc-summary" required placeholder="${esc(t('incSummaryPlaceholder'))}" style="min-height:84px"></textarea>
        </label>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-save-svc-inc">${esc(t('saveIncidentBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-svc-inc').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const res = await adapter.logServiceIncident(ui.operatorData.facility.id, {
        orderId: orderId,
        type: document.getElementById('svc-inc-type').value,
        summary: document.getElementById('svc-inc-summary').value
      });
      if (res.ok) {
        closeDialog();
        showToast(`${res.incident.id} (${t('simulatedTag')})`);
        await refreshAll();
      }
    });
  }

  function openEvInterruptModal(evSessionId) {
    openDialog(t('evInterruptDialogTitle'), `
      <form id="form-ev-interrupt">
        <label class="field-label">${esc(t('evInterruptReasonLabel'))}
          <textarea id="ev-int-reason" required placeholder="${esc(t('evInterruptReasonPlaceholder'))}" style="min-height:84px"></textarea>
        </label>
        <label class="toggle-inline" style="margin-top:10px">
          <input type="checkbox" id="ev-int-oos">
          <span class="small">${esc(t('evInterruptMarkOosLabel'))}</span>
        </label>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-danger-outline" id="btn-confirm-ev-interrupt">${esc(t('evConfirmInterruptBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-ev-interrupt').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const res = await adapter.interruptEvChargingSession(ui.operatorData.facility.id, evSessionId, {
        reason: document.getElementById('ev-int-reason').value,
        markChargerOutOfService: document.getElementById('ev-int-oos').checked
      });
      if (res.ok) {
        closeDialog();
        showToast(`${res.session.sessionCode} → ${t('evStatus_interrupted')}`);
        await refreshAll({ recalculateQuote: true });
      }
    });
  }

  function openEvIncidentModal(chargerId, evSessionId) {
    openDialog(t('evIncDialogTitle'), `
      <form id="form-ev-inc">
        <label class="field-label">${esc(t('incTypeLabel'))}
          <select id="ev-inc-type">
            <option value="charger_fault">${esc(t('evIncType_charger_fault'))}</option>
            <option value="connector_mismatch">${esc(t('evIncType_connector_mismatch'))}</option>
            <option value="charging_interrupted">${esc(t('evIncType_charging_interrupted'))}</option>
            <option value="bay_blocked_by_ice">${esc(t('evIncType_bay_blocked_by_ice'))}</option>
          </select>
        </label>
        <label class="field-label" style="margin-top:12px">${esc(t('incSummaryLabel'))}
          <textarea id="ev-inc-summary" required placeholder="${esc(t('incSummaryPlaceholder'))}" style="min-height:84px"></textarea>
        </label>
        ${chargerId ? `
          <label class="toggle-inline" style="margin-top:10px">
            <input type="checkbox" id="ev-inc-oos">
            <span class="small">${esc(t('evInterruptMarkOosLabel'))}</span>
          </label>
        ` : ''}
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="close-dialog">${esc(t('cancelBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-save-ev-inc">${esc(t('saveIncidentBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-ev-inc').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const oosBox = document.getElementById('ev-inc-oos');
      const res = await adapter.logEvIncident(ui.operatorData.facility.id, {
        chargerId: chargerId || null,
        evSessionId: evSessionId || null,
        type: document.getElementById('ev-inc-type').value,
        summary: document.getElementById('ev-inc-summary').value,
        markChargerOutOfService: oosBox ? oosBox.checked : false
      });
      if (res.ok) {
        closeDialog();
        showToast(`${res.incident.id} (${t('simulatedTag')})`);
        await refreshAll({ recalculateQuote: true });
      }
    });
  }

  function openSimModal() {
    const labels = {
      'op-obelisco': t('actorObelisco'),
      'op-recoleta': t('actorRecoleta'),
      'driver-blocked': t('actorDriverBlocked')
    };
    const activeEmail = ui.context.actor.email;
    openDialog(t('simDialogTitle'), `
      <p class="small muted">${esc(t('simDialogDesc'))}</p>
      <form id="form-sim">
        <label class="field-label" style="margin-top:12px">${esc(t('opActorLabel'))}
          <select id="sel-sim-actor">
            ${ui.context.availableActors.map((a) => `
              <option value="${esc(a.key)}" ${a.email === activeEmail ? 'selected' : ''}>${esc(labels[a.key] || a.fullName)}</option>
            `).join('')}
          </select>
        </label>
        <div class="dialog-footer">
          <button type="button" class="btn-outline" data-action="reset-demo">${esc(t('resetDemoBtn'))}</button>
          <button type="submit" class="btn-primary" id="btn-apply-actor">${esc(t('applyBtn'))}</button>
        </div>
      </form>
    `);

    document.getElementById('form-sim').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await adapter.setSimulatedActor(document.getElementById('sel-sim-actor').value);
      closeDialog();
      await refreshAll();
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

    const mainHtml = ui.tab === 'operator'
      ? renderOperatorView()
      : ui.tab === 'metrics'
        ? renderMetricsView()
        : renderDriverView();

    document.getElementById('app').innerHTML = `
      ${renderHeader()}
      ${mainHtml}
      <footer class="app-footer">${esc(t('footerNote'))}</footer>
      ${renderBottomNav()}
    `;

    if (hosted) window.ParkFinderHostedServices.decorate();
    bindInputs();
  }

  function bindInputs() {
    const facSel = document.getElementById('sel-facility');
    if (facSel) {
      facSel.addEventListener('change', async (ev) => {
        ui.facilityId = ev.target.value;
        ui.selectedChargerId = null;
        ui.slotContention = null;
        ui.overlapNotice = null;
        if (ui.selectedCodes.length > 0) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
      });
    }

    const vehSel = document.getElementById('sel-vehicle');
    if (vehSel) {
      vehSel.addEventListener('change', async (ev) => {
        ui.vehicleType = ev.target.value;
        syncVehicleProfileFromType(ui.vehicleType);
        ui.slotContention = null;
        if (ui.selectedCodes.length > 0 || ui.selectedChargerId) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
      });
    }

    const profSel = document.getElementById('sel-ev-profile');
    if (profSel) {
      profSel.addEventListener('change', async (ev) => {
        ui.vehicleProfileKey = ev.target.value;
        const prof = Catalog.getVehicleProfile(ui.vehicleProfileKey);
        if (prof) ui.vehicleType = prof.vehicleType;
        ui.selectedChargerId = null;
        ui.slotContention = null;
        if (ui.selectedCodes.length > 0) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
      });
    }

    const arrSel = document.getElementById('sel-arrival');
    if (arrSel) {
      arrSel.addEventListener('change', async (ev) => {
        ui.startsAtIso = ev.target.value;
        ui.selectedChargerId = null;
        await refreshAll({ recalculateQuote: true });
      });
    }

    const durSel = document.getElementById('sel-duration');
    if (durSel) {
      durSel.addEventListener('change', async (ev) => {
        ui.stayDurationMinutes = Number(ev.target.value);
        ui.slotContention = null;
        if (ui.selectedCodes.length > 0 || ui.selectedChargerId) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
      });
    }

    const evOnlyChk = document.getElementById('chk-ev-only-garages');
    if (evOnlyChk) {
      evOnlyChk.addEventListener('change', async (ev) => {
        ui.filterEvGaragesOnly = ev.target.checked;
        await refreshAll({ recalculateQuote: true });
      });
    }

    const evPilotChk = document.getElementById('chk-ev-pilot-toggle');
    if (evPilotChk) {
      evPilotChk.addEventListener('change', async (ev) => {
        await adapter.setEvPilotEnabled(ev.target.checked);
        if (!ev.target.checked) ui.selectedChargerId = null;
        await refreshAll({ recalculateQuote: true });
      });
    }

    const consentChk = document.getElementById('chk-consent');
    if (consentChk) {
      consentChk.addEventListener('change', (ev) => {
        ui.consentGranted = ev.target.checked;
        const err = document.getElementById('confirm-error');
        if (err) err.hidden = true;
      });
    }

    document.querySelectorAll('input[name="pay_method"]').forEach((r) => {
      r.addEventListener('change', (ev) => {
        ui.paymentMethod = ev.target.value;
      });
    });
  }

  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'nav') {
      if (hosted && btn.getAttribute('data-tab') === 'operator' && !window.ParkFinderHostedServices.isOperator()) return;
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
      openSimModal();
    } else if (action === 'restore-operator') {
      await adapter.setSimulatedActor('op-obelisco');
      await refreshAll();
    } else if (action === 'toggle-service') {
      const code = btn.getAttribute('data-code');
      const result = Domain.toggleSelectionAntiDuplicate(ui.selectedCodes, code);
      ui.selectedCodes = result.selectedCodes;
      ui.overlapNotice = result.overlapEvent;
      ui.slotContention = null;
      if (ui.selectedCodes.length === 0) ui.consentGranted = false;
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'toggle-charger') {
      const chId = btn.getAttribute('data-charger-id');
      ui.selectedChargerId = ui.selectedChargerId === chId ? null : chId;
      ui.slotContention = null;
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'revalidate-quote') {
      ui.quoteStale = false;
      ui.slotContention = null;
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'sim-slot-loss') {
      const firstCode = ui.selectedCodes[0];
      if (firstCode) {
        await adapter.simulateServiceSlotDepletion(ui.facilityId, firstCode);
        const res = await adapter.confirmBookingWithAddons({
          facilityId: ui.facilityId,
          vehicleType: ui.vehicleType,
          vehicleProfileKey: ui.vehicleProfileKey,
          startsAtIso: ui.startsAtIso,
          stayDurationMinutes: ui.stayDurationMinutes,
          selectedCodes: ui.selectedCodes,
          chargerId: ui.selectedChargerId,
          consentGranted: true,
          paymentMethod: ui.paymentMethod
        });
        if (!res.ok && res.code === 'SERVICE_SLOT_UNAVAILABLE') {
          ui.slotContention = res;
          await refreshAll({ recalculateQuote: false });
        }
      }
    } else if (action === 'accept-parking-only') {
      ui.selectedCodes = [];
      ui.selectedChargerId = null;
      ui.consentGranted = false;
      ui.slotContention = null;
      ui.overlapNotice = null;
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'confirm-booking') {
      const res = await adapter.confirmBookingWithAddons({
        facilityId: ui.facilityId,
        vehicleType: ui.vehicleType,
        vehicleProfileKey: ui.vehicleProfileKey,
        startsAtIso: ui.startsAtIso,
        stayDurationMinutes: ui.stayDurationMinutes,
        selectedCodes: ui.selectedCodes,
        chargerId: ui.selectedChargerId,
        consentGranted: ui.consentGranted,
        paymentMethod: ui.paymentMethod,
        acceptedQuoteId: ui.quote.quoteId,
        idempotencyKey: `ui-${ui.quote.quoteId}`
      });
      if (!res.ok) {
        if (res.code === 'SERVICE_SLOT_UNAVAILABLE') {
          ui.slotContention = res;
          render();
          return;
        }
        const err = document.getElementById('confirm-error');
        if (err) {
          err.textContent = res.code === 'CONSENT_REQUIRED' ? t('consentMissingError') : (t('evElig_' + res.code) || res.code);
          err.hidden = false;
        }
        return;
      }
      ui.selectedCodes = [];
      ui.selectedChargerId = null;
      ui.consentGranted = false;
      ui.overlapNotice = null;
      ui.slotContention = null;
      showToast(`${res.booking.bookingCode} (${t('simulatedTag')})`);
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'cancel-service-only') {
      const res = await adapter.cancelServiceOrder(btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(t('serviceCancelledKeepParkingNote'));
        await refreshAll({ recalculateQuote: true });
      } else { showActionFailure(res); }
    } else if (action === 'cancel-ev-only') {
      const res = await adapter.cancelEvSessionOnly(btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(t('evPartialCancelledToast'));
        await refreshAll({ recalculateQuote: true });
      } else { showActionFailure(res); }
    } else if (action === 'cancel-booking') {
      const res = await adapter.cancelFullBooking(btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(t('bookingCancelledNote'));
        await refreshAll({ recalculateQuote: true });
      } else { showActionFailure(res); }
    } else if (action === 'op-filter') {
      ui.opFilter = btn.getAttribute('data-val');
      render();
    } else if (action === 'order-status') {
      const res = await adapter.transitionServiceOrderStatus(
        ui.operatorData.facility.id,
        btn.getAttribute('data-id'),
        btn.getAttribute('data-next')
      );
      if (!res.ok) {
        showToast(res.code === 'CONSENT_REQUIRED_BLOCKED' ? t('opNoConsentError') : res.code);
        return;
      }
      showToast(`${res.order.orderCode} → ${t('svcStatus_' + res.order.status)}`);
      await refreshAll();
    } else if (action === 'toggle-charger-oos') {
      const res = await adapter.setChargerOperationalStatus(
        ui.operatorData.facility.id,
        btn.getAttribute('data-id'),
        btn.getAttribute('data-next')
      );
      if (res.ok) {
        showToast(`${res.charger.id} → ${t('evStatus_' + res.charger.operationalStatus)}`);
        await refreshAll({ recalculateQuote: true });
      }
    } else if (action === 'ev-start') {
      const res = await adapter.startEvChargingSession(ui.operatorData.facility.id, btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(`${res.session.sessionCode} → ${t('evStatus_charging')}`);
        await refreshAll();
      } else {
        showToast(res.code);
      }
    } else if (action === 'ev-complete') {
      const res = await adapter.completeEvChargingSession(ui.operatorData.facility.id, btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(`${res.session.sessionCode} → ${t('evStatus_completed')}`);
        await refreshAll();
      }
    } else if (action === 'open-ev-interrupt') {
      openEvInterruptModal(btn.getAttribute('data-id'));
    } else if (action === 'open-ev-incident') {
      openEvIncidentModal(btn.getAttribute('data-charger'), btn.getAttribute('data-session'));
    } else if (action === 'open-catalog-config') {
      openCatalogConfigModal();
    } else if (action === 'open-svc-incident') {
      openServiceIncidentModal(btn.getAttribute('data-id'));
    } else if (action === 'reset-demo') {
      await adapter.resetDemoData();
      ui.selectedCodes = [];
      ui.selectedChargerId = null;
      ui.consentGranted = false;
      ui.quoteStale = false;
      ui.slotContention = null;
      ui.overlapNotice = null;
      closeDialog();
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'close-dialog') {
      closeDialog();
    }
  });

  const dlg = document.getElementById('addons-dialog');
  document.getElementById('addons-dialog-close').addEventListener('click', closeDialog);
  dlg.addEventListener('close', () => {
    if (ui.lastFocus && ui.lastFocus.isConnected) ui.lastFocus.focus();
  });

  refreshAll({ recalculateQuote: true });
})();

}
