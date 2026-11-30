/* =============================================================================
 * parkFinder — V3 Add-ons Module (Antigravity Independent Module · PF-D29)
 * addons-app.js — Interactive Urban Minimal v0.2 UI Controller
 * ============================================================================= */
(function () {
  'use strict';

  const Catalog = window.ParkFinderAddonsCatalog;
  const I18n = window.ParkFinderAddonsI18n;
  const Domain = window.ParkFinderAddonsDomain;
  const AdapterFactory = window.ParkFinderAddonsAdapter;

  const PREF_LANG_KEY = 'parkfinder_v3_addons_lang';
  const PREF_THEME_KEY = 'parkfinder_v3_addons_theme';

  const adapter = window.ParkFinderCustomAddonsAdapter || AdapterFactory.createSyntheticAddonsAdapter();

  const ui = {
    lang: readPref(PREF_LANG_KEY, 'es'),
    dark: readPref(PREF_THEME_KEY, 'light') === 'dark',
    tab: 'driver', // 'driver' | 'operator' | 'metrics'
    facilityId: 'fac-obelisco',
    vehicleType: 'car',
    stayDurationMinutes: 120,
    paymentMethod: 'pay_at_garage',
    selectedCodes: [], // AC-ADD-01: NEVER preselected!
    consentGranted: false,
    quote: null,
    quoteStale: false,
    slotContention: null,
    overlapNotice: null,
    opFilter: 'all',
    context: null,
    catalogData: null,
    sessionBookings: [],
    operatorData: null,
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

  async function refreshAll(options) {
    const opts = options || {};
    ui.context = await adapter.getContext();
    ui.catalogData = await adapter.listFacilityCatalog(ui.facilityId, ui.vehicleType, ui.stayDurationMinutes);
    const bookingsRes = await adapter.listSessionBookings();
    ui.sessionBookings = bookingsRes.ok ? bookingsRes.bookings : [];

    if (!ui.quote || opts.recalculateQuote) {
      const qRes = await adapter.quoteBookingWithAddons({
        facilityId: ui.facilityId,
        vehicleType: ui.vehicleType,
        stayDurationMinutes: ui.stayDurationMinutes,
        selectedCodes: ui.selectedCodes
      });
      if (qRes.ok) {
        ui.quote = qRes.quote;
        ui.selectedCodes = qRes.quote.selectedCodes.slice();
        ui.quoteStale = false;
      }
    }

    const opFacId = ui.context.operatorFacility ? ui.context.operatorFacility.id : null;
    ui.operatorData = opFacId ? await adapter.listFacilityServiceOrders(opFacId) : { ok: false, code: 'UNAUTHORIZED_ROLE' };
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
        <strong>${esc(t('conceptLeft'))}</strong>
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

        <nav class="main-nav" aria-label="Navegación Add-ons">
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
      <nav class="bottom-nav" aria-label="Navegación móvil">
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
  // View 1: Driver Optional Checkout with Add-ons (AC-ADD-01..03, 05, 06)
  // ===========================================================================

  function renderDriverView() {
    const cat = ui.catalogData;
    const quote = ui.quote;
    const hasAddons = quote && quote.selectedItems.length > 0;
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
          <span class="badge badge-sim">${esc(t('simChip'))}</span>
        </div>

        <div class="checkout-grid">
          <!-- Left Column: Scenario + Optional Add-ons Catalog + V3.1 Extensibility -->
          <div>
            <section class="panel">
              <h2>${esc(t('scenarioPanelTitle'))}</h2>
              <div class="scenario-grid">
                <label class="field-label">${esc(t('scenarioGarageLabel'))}
                  <select id="sel-facility">
                    ${ui.context.facilities.map((f) => `
                      <option value="${esc(f.id)}" ${f.id === ui.facilityId ? 'selected' : ''}>${esc(f.name)}</option>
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
            </section>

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

              <!-- Explicit Consent Box (appears ONLY when >=1 add-on selected; AC-ADD-04 / AC-ADD-06) -->
              ${hasAddons ? `
                <div class="consent-box" id="consent-box">
                  <strong class="small">${esc(t('consentTitle'))}</strong>
                  <label class="consent-check">
                    <input type="checkbox" id="chk-consent" ${ui.consentGranted ? 'checked' : ''}>
                    <span class="small">${esc(consentText)}</span>
                  </label>
                </div>
              ` : ''}

              <!-- Extensible V3.1 Future Services Disclosure (NOT IMPLEMENTED) -->
              <details class="roadmap-box" id="v31-roadmap-details">
                <summary>${esc(t('v31RoadmapSummary'))}</summary>
                <p class="micro muted" style="margin-bottom:10px">${esc(t('v31RoadmapNote'))}</p>
                <div class="v31-grid">
                  ${cat.plannedV31.map((bp) => `
                    <div class="v31-card" data-planned-code="${esc(bp.code)}">
                      <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px">
                        <strong class="small">${esc(t('svc_' + bp.code + '_name'))}</strong>
                        <span class="badge badge-neutral micro">${esc(t('plannedBadge'))}</span>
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

              ${hasAddons ? quote.selectedItems.map((item) => `
                <div class="summary-row">
                  <span>${esc(t('svc_' + item.serviceCode + '_name'))} <span class="micro muted">(${esc(I18n.formatDuration(item.durationMin, ui.lang))})</span></span>
                  <strong class="tabular">${esc(I18n.formatArs(item.priceArs, ui.lang))}</strong>
                </div>
              `).join('') : `<p class="micro muted" id="parking-only-note" style="padding:6px 0">${esc(t('noAddonsSelectedNote'))}</p>`}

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
                ${hasAddons ? esc(t('confirmBookingBtn')) : esc(t('confirmParkingOnlyBtn'))}
              </button>

              ${hasAddons ? `
                <button type="button" class="btn-outline btn-sm" id="btn-sim-slot-loss" data-action="sim-slot-loss" style="width:100%;margin-top:8px">
                  ${esc(t('simulateSlotLossBtn'))}
                </button>
              ` : ''}
            </section>
          </div>
        </div>

        <!-- Session Bookings (Independent service cancellation AC-ADD-05) -->
        <section class="panel" style="margin-top:18px">
          <h2>${esc(t('recentBookingsTitle'))}</h2>
          <div class="order-list" style="margin-top:12px">
            ${ui.sessionBookings.slice(0, 5).map((b) => `
              <article class="order-card" data-booking-id="${esc(b.id)}">
                <div class="order-head">
                  <div>
                    <strong class="mono">${esc(b.bookingCode)}</strong>
                    <span class="badge ${b.bookingStatus === 'cancelled' ? 'badge-danger' : 'badge-soft'}" style="margin-left:6px">${esc(b.bookingStatus)}</span>
                    <span class="badge badge-sim" style="margin-left:4px">${esc(b.quoteId)}</span>
                    <p class="micro muted" style="margin-top:4px">${esc(t('veh_' + b.vehicleType))} · ${esc(I18n.formatDuration(b.stayDurationMinutes, ui.lang))} · ${esc(t('parkingSubtotalLabel'))} ${esc(I18n.formatArs(b.parkingSubtotalArs, ui.lang))} + ${esc(t('addonsSubtotalLabel'))} ${esc(I18n.formatArs(b.addonsSubtotalArs, ui.lang))} = <strong>${esc(I18n.formatArs(b.grandTotalArs, ui.lang))}</strong></p>
                  </div>
                  ${b.bookingStatus !== 'cancelled' ? `
                    <button type="button" class="btn-danger-outline btn-sm" data-action="cancel-booking" data-id="${esc(b.id)}">${esc(t('cancelWholeBookingBtn'))}</button>
                  ` : ''}
                </div>
                ${b.bookingStatus === 'cancelled' ? `<p class="micro" style="color:var(--danger-ink)">${esc(t('bookingCancelledNote'))}</p>` : ''}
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
  // View 2: Operator Service Fulfillment & Catalog Config (AC-ADD-04)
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

        <section class="panel">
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
  // View 3: Synthetic Pilot Metrics & V3.1 Extensibility Matrix (AC-ADD-07)
  // ===========================================================================

  function fmtPct(v) { return v === null || v === undefined ? t('notAvailable') : `${v}%`; }

  function renderMetricsView() {
    const m = ui.metricsData.metrics;
    const d = m.denominators;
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

        <section class="panel">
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
                    <td class="micro">${bp.requiresVehicleAccessConsent || bp.requiresVehicleMovementConsent ? 'Required' : 'Optional / Scope'}</td>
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
  // Dialogs (Catalog Config, Service Incident, QA Actor Switcher)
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

    bindInputs();
  }

  function bindInputs() {
    const facSel = document.getElementById('sel-facility');
    if (facSel) {
      facSel.addEventListener('change', async (ev) => {
        ui.facilityId = ev.target.value;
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
        ui.slotContention = null;
        if (ui.selectedCodes.length > 0) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
      });
    }

    const durSel = document.getElementById('sel-duration');
    if (durSel) {
      durSel.addEventListener('change', async (ev) => {
        ui.stayDurationMinutes = Number(ev.target.value);
        ui.slotContention = null;
        if (ui.selectedCodes.length > 0) {
          ui.quoteStale = true;
          await refreshAll({ recalculateQuote: false });
        } else {
          await refreshAll({ recalculateQuote: true });
        }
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
          stayDurationMinutes: ui.stayDurationMinutes,
          selectedCodes: ui.selectedCodes,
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
      ui.consentGranted = false;
      ui.slotContention = null;
      ui.overlapNotice = null;
      await refreshAll({ recalculateQuote: true });
    } else if (action === 'confirm-booking') {
      const res = await adapter.confirmBookingWithAddons({
        facilityId: ui.facilityId,
        vehicleType: ui.vehicleType,
        stayDurationMinutes: ui.stayDurationMinutes,
        selectedCodes: ui.selectedCodes,
        consentGranted: ui.consentGranted,
        paymentMethod: ui.paymentMethod,
        idempotencyKey: `ui-${ui.quote.quoteId}-${Date.now()}`
      });
      if (!res.ok) {
        if (res.code === 'SERVICE_SLOT_UNAVAILABLE') {
          ui.slotContention = res;
          render();
          return;
        }
        const err = document.getElementById('confirm-error');
        if (err) {
          err.textContent = res.code === 'CONSENT_REQUIRED' ? t('consentMissingError') : res.code;
          err.hidden = false;
        }
        return;
      }
      ui.selectedCodes = [];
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
      }
    } else if (action === 'cancel-booking') {
      const res = await adapter.cancelFullBooking(btn.getAttribute('data-id'));
      if (res.ok) {
        showToast(t('bookingCancelledNote'));
        await refreshAll({ recalculateQuote: true });
      }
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
    } else if (action === 'open-catalog-config') {
      openCatalogConfigModal();
    } else if (action === 'open-svc-incident') {
      openServiceIncidentModal(btn.getAttribute('data-id'));
    } else if (action === 'reset-demo') {
      await adapter.resetDemoData();
      ui.selectedCodes = [];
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
