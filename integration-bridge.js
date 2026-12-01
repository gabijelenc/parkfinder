if (window.ParkFinderRuntime && window.ParkFinderRuntime.isAcademic) {
/* Academic integration. V2 parking/operator writes use local PostgreSQL.
   Service/EV rules and identity selection remain explicit simulations. */
(function () {
  'use strict';
  const OPKEY = 'parkfinder_v3_operator_antigravity_v1';
  const ADDKEY = 'parkfinder_v3_addons_antigravity_v1';
  const path = location.pathname;
  const isOperator = path.includes('/operator-panel/');
  const isAddons = path.includes('/addons-module/');
  let evEnabled = new URLSearchParams(location.search).get('ev') === '1';
  const linkedId = new URLSearchParams(location.search).get('booking');
  const offeredQuotes = new Map();
  let driverBookings = [];
  const prefLang = localStorage.getItem('parkfinder.v3.lang') || localStorage.getItem('parkfinder.v2.lang') || 'es';
  const prefTheme = localStorage.getItem('parkfinder.v3.theme') || localStorage.getItem('parkfinder.v2.theme') || 'light';
  ['parkfinder_v3_op_lang','parkfinder_v3_addons_lang'].forEach(k => localStorage.setItem(k,prefLang));
  ['parkfinder_v3_op_theme','parkfinder_v3_addons_theme'].forEach(k => localStorage.setItem(k,prefTheme));
  function read(key, seed) {
    try { return JSON.parse(localStorage.getItem(key)) || seed(); }
    catch (_) { return seed(); }
  }
  function write(key, state) { localStorage.setItem(key, JSON.stringify(state)); }
  function facility(slug) { return slug.replace('garage-', 'fac-'); }
  let parkingRequest=null;
  let parkingReadAt=0;
  const cancellations=new Map();
  function invalidateParking() { parkingReadAt=0; }
  async function refreshParking(force=false) {
    if (parkingRequest) return parkingRequest;
    if (!force && parkingReadAt && Date.now()-parkingReadAt<1000) return driverBookings;
    parkingRequest=(async () => {
      const response=await fetch('/demo/bookings',{cache:'no-store'});
      if (!response.ok) throw Object.assign(new Error('Local parking backend unavailable'),{code:'LOCAL_BACKEND_UNAVAILABLE'});
      const result=await response.json();
      if (!result.ok || !Array.isArray(result.bookings)) throw new Error('Invalid local parking response');
      driverBookings=result.bookings;
      await reconcileAddons();
      parkingReadAt=Date.now();
      return driverBookings;
    })();
    try { return await parkingRequest; }
    finally { parkingRequest=null; }
  }
  function serviceState() {
    const raw=localStorage.getItem(ADDKEY);
    if (!raw) return null;
    const state=JSON.parse(raw);
    if (!state || !Array.isArray(state.bookings) || !Array.isArray(state.serviceOrders) || !Array.isArray(state.evSessions)) throw new Error('Invalid simulated service state');
    return state;
  }
  function operationalRejection(state,id) {
    if (state && state.evSessions.some(s => s.bookingId===id && s.status==='charging')) return {ok:false,code:'ACTIVE_EV_SESSION_IN_PROGRESS'};
    if (state && state.serviceOrders.some(s => s.bookingId===id && s.status==='in_progress')) return {ok:false,code:'ACTIVE_WASH_SERVICE_IN_PROGRESS'};
    return null;
  }
  async function cancelParking(id,commit) {
    if (cancellations.has(id)) return cancellations.get(id);
    const run=async () => {
      let before;
      try {
        const state=serviceState();
        const blocked=operationalRejection(state,id);
        if (blocked) return blocked; // No adapter mutation, SQL request or QR revocation.
        before=localStorage.getItem(ADDKEY);
        if (state && state.bookings.some(b => b.id===id)) {
          const factory=window.ParkFinderAddonsAdapter;
          if (!factory) return {ok:false,code:'SERVICE_STATE_UNAVAILABLE'};
          const checked=await factory.createSyntheticAddonsAdapter({evPilotEnabled:evEnabled}).cancelFullBooking(id);
          if (!checked.ok) return checked;
        }
        let actual=await commit();
        if (actual && actual.code==='ALREADY_CANCELLED') actual={...actual,ok:true,idempotentReplay:true};
        if (!actual || !actual.ok) {
          if (before!==null) localStorage.setItem(ADDKEY,before);
          return actual || {ok:false,code:'LOCAL_BACKEND_UNAVAILABLE'};
        }
        invalidateParking();
        return actual;
      } catch (_) {
        if (before!==undefined && before!==null) localStorage.setItem(ADDKEY,before);
        return {ok:false,code:'SERVICE_STATE_UNAVAILABLE'};
      }
    };
    const promise=(navigator.locks ? navigator.locks.request('pf-cancel-'+id,run) : run());
    cancellations.set(id,promise);
    try { return await promise; } finally { cancellations.delete(id); }
  }
  async function reconcileAddons() {
    const state=serviceState();
    if (!state) return;
    let changed=false;
    for (const prior of state.bookings.filter(b => b.linkedParkingId)) {
      const parking=driverBookings.find(b => b.id===prior.linkedParkingId);
      if (!parking) continue;
      if (parking.status==='cancelled' && prior.bookingStatus!=='cancelled') {
        const blocked=operationalRejection(state,prior.id);
        if (blocked) throw Object.assign(new Error('Parking/service state conflict; review local data'),{code:'OPERATIONAL_STATE_CONFLICT'});
        const factory=window.ParkFinderAddonsAdapter;
        if (!factory) throw new Error('Service adapter unavailable');
        const result=await factory.createSyntheticAddonsAdapter({evPilotEnabled:evEnabled}).cancelFullBooking(prior.id);
        if (!result.ok) throw Object.assign(new Error(result.code),{code:result.code});
        // Adapter persisted cancellation. Re-read instead of overwriting it with an old snapshot.
        return reconcileAddons();
      }
      const amount=Number(parking.totalAmount);
      if (prior.parkingSubtotalArs!==amount || prior.endsAt!==parking.endsAt) {
        if (prior.acceptedParkingSubtotalArs===undefined) prior.acceptedParkingSubtotalArs=prior.parkingSubtotalArs;
        prior.parkingSubtotalArs=amount;
        prior.grandTotalArs=amount+Number(prior.addonsSubtotalArs || 0);
        prior.startsAt=parking.startsAt; prior.endsAt=parking.endsAt;
        prior.stayDurationMinutes=Math.round((Date.parse(parking.endsAt)-Date.parse(parking.startsAt))/60000);
        changed=true;
      }
    }
    if (changed) write(ADDKEY,state);
  }
  function serviceAmount(id) {
    const state=serviceState();
    const booking=state && state.bookings.find(b => b.id===id || b.linkedParkingId===id);
    return booking ? Number(booking.addonsSubtotalArs || 0) : 0;
  }
  function breakdownHtml(booking) {
    const lang=document.documentElement.lang;
    const en=lang==='en';
    const parking=Number(booking.cost!==undefined ? booking.cost : booking.totalAmount);
    const services=serviceAmount(booking.uuid || booking.id);
    const cancelled=booking.status==='cancelled';
    const money=n => new Intl.NumberFormat(en?'en-US':'es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(n);
    return '<div class="academic-breakdown" data-academic-breakdown="'+(booking.uuid || booking.id)+'">'+
      (en?'Parking (local SQL): ':'Estacionamiento (SQL local): ')+money(parking)+
      (services ? '<br>'+(cancelled ? (en?'Original simulated services (cancelled): ':'Servicios simulados originales (cancelados): ') : (en?'Simulated services: ':'Servicios simulados: '))+money(services)+'<br><strong>'+(cancelled ? (en?'Original demo total: ':'Total original demo: ') : (en?'Combined demo total: ':'Total combinado demo: '))+money(parking+services)+'</strong>' : '')+'</div>';
  }
  window.ParkFinderAcademic={cancelParking,invalidateParking,refreshParking,breakdownHtml};
  function operatorBooking(b) {
    return {
      id:b.id, bookingCode:b.bookingCode, facilityId:facility(b.facilitySlug),
      facilitySlug:b.facilitySlug, canonicalGarageId:b.facilitySlug,
      bayLabel:b.spaceLabel || 'Asignada / Assigned', driverName:'Academic Driver',
      driverContact:'driver@example.invalid',
      vehicle:{type:b.vehicleSnapshot.vehicle_type || 'car',plate:b.vehicleSnapshot.plate,makeModel:'QA',heightM:b.vehicleSnapshot.height_m || 1.45},
      startsAt:b.startsAt, endsAt:b.endsAt, status:b.status,
      checkedInAt:b.status === 'checked_in' || b.status === 'completed' ? b.startsAt : null,
      checkedOutAt:b.status === 'completed' ? b.endsAt : null,
      paymentMethod:b.paymentMethod, paymentStatus:b.paymentStatus,
      parkingAmount:Number(b.totalAmount), simulatedServicesAmount:serviceAmount(b.id),
      totalAmount:Number(b.totalAmount)+serviceAmount(b.id),
      totalAmountArs:Number(b.totalAmount)+serviceAmount(b.id), estimatedTotalArs:Number(b.totalAmount)+serviceAmount(b.id),
      cancellationFeeArs:Number(b.cancellationFeeAmount || 0), events:[], simulated:true,
      localParking:true
    };
  }
  function syncOperator() {
    const factory=window.ParkFinderOperatorAdapter;
    const state=read(OPKEY,factory.createSeedState);
    driverBookings.forEach(b => {
      // Retain all facilities in the operator data; authorization stays in the adapter/RPC.
      if (!state.facilities[facility(b.facilitySlug)]) {
        state.facilities[facility(b.facilitySlug)]={id:facility(b.facilitySlug),slug:b.facilitySlug,name:b.facilityName,totalCapacity:0};
      }
      const previous=state.bookings.find(x => x.id===b.id);
      const current=operatorBooking(b);
      if (previous) {
        current.events=previous.events || [];
        current.checkedInAt=previous.checkedInAt || current.checkedInAt;
        current.checkedOutAt=previous.checkedOutAt || current.checkedOutAt;
        current.actualDurationMinutes=previous.actualDurationMinutes;
        if (previous.paymentStatus==='operator_recorded_simulated') current.paymentStatus=previous.paymentStatus;
      }
      state.bookings=state.bookings.filter(x => x.id!==b.id);
      state.bookings.push(current);
    });
    // Add-on-only demo bookings also appear in the simulated operations queue.
    const addons=read(ADDKEY,() => ({bookings:[]}));
    addons.bookings.filter(b => !driverBookings.some(x => x.id===b.id)).forEach(b => {
      if (!state.facilities[b.facilityId]) return;
      const previous=state.bookings.find(x => x.id===b.id);
      state.bookings=state.bookings.filter(x => x.id!==b.id);
      state.bookings.push({
        ...b, status:b.bookingStatus, bayLabel:'Demo service bay', startsAt:b.startsAt || state.referenceNowIso,
        endsAt:b.endsAt || state.referenceNowIso, vehicle:{type:b.vehicleType,plate:b.plate,heightM:1.45},
        totalAmount:Number(b.grandTotalArs), totalAmountArs:Number(b.grandTotalArs), estimatedTotalArs:Number(b.grandTotalArs),events:previous?.events || [],simulated:true
      });
    });
    write(OPKEY,state);
  }
  function persistOperatorAction(method,args,result) {
    const b=driverBookings.find(x => x.id===args[1]);
    if (!b || !result.ok || !['performCheckIn','performCheckOut'].includes(method)) return Promise.resolve(result);
    const state=read(OPKEY,window.ParkFinderOperatorAdapter.createSeedState);
    return fetch('/demo/operator',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({actor:state.activeActorKey,bookingId:b.id,status:method==='performCheckIn'?'checked_in':'completed'})})
      .then(r => r.json()).then(actual => { invalidateParking(); return actual.ok ? result : actual; });
  }
  if (isOperator) {
    const factory=window.ParkFinderOperatorAdapter;
    const prototype=factory.createSyntheticOperatorAdapter();
    const custom={};
    Object.keys(prototype).forEach(method => {
      if (typeof prototype[method] !== 'function') { custom[method]=prototype[method]; return; }
      custom[method]=async function (...args) {
        await refreshParking(['performCheckIn','performCheckOut'].includes(method));
        syncOperator();
        if (method==='performCheckOut') {
          const addons=read(ADDKEY,() => ({evSessions:[],serviceOrders:[]}));
          args[2]={...(args[2] || {}),
            activeEvSessionCharging:addons.evSessions.some(s => s.bookingId===args[1] && s.status==='charging'),
            activeWashOrderInProgress:addons.serviceOrders.some(s => s.bookingId===args[1] && s.status==='in_progress')};
        }
        const adapter=factory.createSyntheticOperatorAdapter();
        const before=localStorage.getItem(OPKEY);
        const result=await adapter[method](...args);
        const committed=await persistOperatorAction(method,args,result);
        if (!committed.ok && result.ok) localStorage.setItem(OPKEY,before);
        return committed;
      };
    });
    window.ParkFinderCustomOperatorAdapter=custom;
  }
  function linkedParking() { return driverBookings.find(b => b.id===linkedId); }
  function linkedParams(params) {
    const b=linkedParking();
    if (!b) return params;
    return {...params,facilityId:facility(b.facilitySlug),
      startsAtIso:b.startsAt,stayDurationMinutes:Math.round((Date.parse(b.endsAt)-Date.parse(b.startsAt))/60000),
      vehicleType:b.vehicleSnapshot.vehicle_type || 'car'};
  }
  function lockParkingTotal(quote,b) {
    if (!quote || !b) return;
    quote.parkingSubtotalArs=Number(b.totalAmount);
    quote.grandTotalArs=quote.parkingSubtotalArs+Number(quote.addonsSubtotalArs || 0);
  }
  function quoteKey(p) {
    return JSON.stringify([p.facilityId,p.vehicleType,p.vehicleProfileKey,p.startsAtIso,p.stayDurationMinutes,p.selectedCodes || [],p.chargerId || null]);
  }
  if (isAddons) {
    const factory=window.ParkFinderAddonsAdapter;
    const prototype=factory.createSyntheticAddonsAdapter({evPilotEnabled:evEnabled});
    const custom={};
    Object.keys(prototype).forEach(method => {
      if (typeof prototype[method] !== 'function') { custom[method]=prototype[method]; return; }
      custom[method]=async function (...args) {
        await refreshParking(['confirmBookingWithAddons','cancelFullBooking'].includes(method));
        const b=linkedParking();
        if (method==='cancelFullBooking' && driverBookings.some(x => x.id===args[0])) {
          return cancelParking(args[0],async () => {
            const response=await fetch('/demo/parking-cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bookingId:args[0]})});
            return response.json();
          });
        }
        if (method==='setEvPilotEnabled') evEnabled=!!args[0];
        if (['quoteBookingWithAddons','confirmBookingWithAddons'].includes(method)) {
          if (linkedId && (!b || !['confirmed','checked_in'].includes(b.status))) return {ok:false,code:'BOOKING_NOT_ACTIVE'};
          args[0]=linkedParams(args[0]);
        }
        if (method==='confirmBookingWithAddons') {
          const state=read(ADDKEY,factory.createSeedState);
          if (b && state.bookings.some(x => x.linkedParkingId===b.id) && !state.idempotencyKeys['confirm:'+args[0].idempotencyKey]) return {ok:false,code:'SERVICES_ALREADY_ATTACHED'};
          const offered=offeredQuotes.get(args[0].acceptedQuoteId);
          if (!offered || offered.key!==quoteKey(args[0]) || (b && offered.parkingAmount!==Number(b.totalAmount)) || Date.now()>offered.expires) {
            return {ok:false,code:'REVALIDATION_REQUIRED'};
          }
        }
        const adapter=factory.createSyntheticAddonsAdapter({evPilotEnabled:evEnabled});
        const result=await adapter[method](...args);
        if (method==='getContext') result.linkedParking=b || null;
        if (method==='quoteBookingWithAddons' && result.ok) {
          lockParkingTotal(result.quote,b);
          offeredQuotes.set(result.quote.quoteId,{key:quoteKey(args[0]),parkingAmount:b ? Number(b.totalAmount) : null,expires:Date.now()+300000});
        }
        if (method==='confirmBookingWithAddons' && result.ok && b) {
          const state=read(ADDKEY,factory.createSeedState);
          const generatedId=result.booking.id;
          const booking=state.bookings.find(x => x.id===generatedId);
          booking.id=b.id; booking.bookingCode=b.bookingCode; booking.linkedParkingId=b.id;
          if (booking.acceptedParkingSubtotalArs===undefined) booking.acceptedParkingSubtotalArs=Number(b.totalAmount);
          booking.parkingSubtotalArs=Number(b.totalAmount); booking.grandTotalArs=booking.parkingSubtotalArs+booking.addonsSubtotalArs;
          booking.plate=b.vehicleSnapshot.plate; booking.startsAt=b.startsAt; booking.endsAt=b.endsAt;
          state.serviceOrders.forEach(o => {if(o.bookingId===generatedId){o.bookingId=b.id;o.bookingCode=b.bookingCode;}});
          state.evSessions.forEach(o => {if(o.bookingId===generatedId){o.bookingId=b.id;o.bookingCode=b.bookingCode;}});
          Object.keys(state.idempotencyKeys).forEach(k => {if(state.idempotencyKeys[k]===generatedId) state.idempotencyKeys[k]=b.id;});
          write(ADDKEY,state); result.booking=booking;
        }
        return result;
      };
    });
    Object.keys(custom).forEach(method => {
      if (typeof custom[method]!=='function') return;
      const invoke=custom[method];
      custom[method]=async (...args) => {
        try { return await invoke(...args); }
        catch (error) { return {ok:false,code:error.code || 'LOCAL_BACKEND_UNAVAILABLE',retryable:true}; }
      };
    });
    window.ParkFinderCustomAddonsAdapter=custom;
  }
  function installNav() {
    const english=(isOperator || isAddons ? prefLang : document.documentElement.lang)==='en';
    const nav=document.createElement('nav');
    nav.className='academic-nav';
    nav.setAttribute('aria-label',english?'Academic demo navigation':'Navegación de la demo académica');
    const text=english
      ? ['Academic demo · local SQL / simulated identity and services','Explore','Operator','Services','Enter demo']
      : ['Demo académica · SQL local / identidad y servicios simulados','Explorar','Operador','Servicios','Entrar a la demo'];
    nav.innerHTML='<strong>'+text[0]+'</strong>';
    [['/',text[1]],['/operator-panel/',text[2]],['/addons-module/',text[3]]].forEach(([href,label]) => {
      const a=document.createElement('a');a.href=href;a.textContent=label;
      if ((href==='/' && !isOperator && !isAddons) || (href!=='/' && path.startsWith(href))) a.setAttribute('aria-current','page');
      nav.append(a);
    });
    if (!isOperator && !isAddons) {
      const enter=document.createElement('button');enter.id='academicEnter';enter.textContent='Demo';enter.setAttribute('aria-label',text[4]);enter.title=text[4];
      enter.onclick=async () => {
        const result=await window.ParkFinderSupabase.signIn({email:'driver@example.invalid',password:'academic'});
        if (!result.ok) enter.textContent=english?'Start the local laboratory':'Iniciá el laboratorio local';
      };
      nav.append(enter);
    }
    document.body.prepend(nav);
  }
  function persistPrefs() {
    const lang=document.documentElement.lang;
    const theme=document.documentElement.dataset.theme;
    if (lang) localStorage.setItem('parkfinder.v3.lang',lang);
    if (theme) localStorage.setItem('parkfinder.v3.theme',theme);
    if (lang) localStorage.setItem('parkfinder.v2.lang',lang);
    if (theme) localStorage.setItem('parkfinder.v2.theme',theme);
    const nav=document.querySelector('.academic-nav');
    if (nav) { nav.remove(); installNav(); }
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',installNav);
  else installNav();
  new MutationObserver(persistPrefs).observe(document.documentElement,{attributes:true,attributeFilter:['lang','data-theme']});
  if (!isOperator && !isAddons) {
    // Accessible attachment entry point on each confirmed booking.
    const observer=new MutationObserver(function () {
      document.querySelectorAll('[data-view-qr]').forEach(button => {
        const b=window.ParkFinderApp.getBookings().find(x => (x.bookingCode || x.id)===button.dataset.viewQr);
        if (!b || !['confirmed','checked_in'].includes(b.status) || !['garage-obelisco','garage-recoleta','garage-chacarita'].includes(b.garageId) || button.parentElement.querySelector('.academic-services-link')) return;
        const a=document.createElement('a');a.className='academic-services-link';a.href='/addons-module/?booking='+encodeURIComponent(b.uuid || b.id);
        a.textContent=window.ParkFinderApp.state.lang==='en'?'Optional services (simulated)':'Servicios opcionales (simulados)';
        button.parentElement.append(a);
      });
    });
    observer.observe(document.getElementById('bookingsModal'),{childList:true,subtree:true});
  }
})();

}
