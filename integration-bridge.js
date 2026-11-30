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
  async function refreshParking() {
    const response = await fetch('/demo/bookings');
    if (!response.ok) throw new Error('Local parking backend unavailable');
    const result = await response.json();
    driverBookings = result.bookings || [];
    return driverBookings;
  }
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
      totalAmountArs:Number(b.totalAmount), estimatedTotalArs:Number(b.totalAmount),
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
      }
      state.bookings=state.bookings.filter(x => x.id!==b.id);
      state.bookings.push(current);
    });
    // Add-on-only demo bookings also appear in the simulated operations queue.
    const addons=read(ADDKEY,() => ({bookings:[]}));
    addons.bookings.filter(b => !driverBookings.some(x => x.id===b.id)).forEach(b => {
      if (!state.facilities[b.facilityId] || state.bookings.some(x => x.id===b.id)) return;
      state.bookings.push({
        ...b, status:b.bookingStatus, bayLabel:'Demo service bay', startsAt:b.startsAt || state.referenceNowIso,
        endsAt:b.endsAt || state.referenceNowIso, vehicle:{type:b.vehicleType,plate:b.plate,heightM:1.45},
        totalAmountArs:b.grandTotalArs, estimatedTotalArs:b.grandTotalArs,events:[],simulated:true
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
      .then(r => r.json()).then(actual => actual.ok ? result : actual);
  }
  if (isOperator) {
    const factory=window.ParkFinderOperatorAdapter;
    const prototype=factory.createSyntheticOperatorAdapter();
    const custom={};
    Object.keys(prototype).forEach(method => {
      if (typeof prototype[method] !== 'function') { custom[method]=prototype[method]; return; }
      custom[method]=async function (...args) {
        await refreshParking();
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
        await refreshParking();
        const b=linkedParking();
        if (method==='setEvPilotEnabled') evEnabled=!!args[0];
        if (['quoteBookingWithAddons','confirmBookingWithAddons'].includes(method)) {
          if (linkedId && (!b || !['confirmed','checked_in'].includes(b.status))) return {ok:false,code:'BOOKING_NOT_ACTIVE'};
          args[0]=linkedParams(args[0]);
        }
        if (method==='confirmBookingWithAddons') {
          const state=read(ADDKEY,factory.createSeedState);
          if (b && state.bookings.some(x => x.linkedParkingId===b.id) && !state.idempotencyKeys['confirm:'+args[0].idempotencyKey]) return {ok:false,code:'SERVICES_ALREADY_ATTACHED'};
          const offered=offeredQuotes.get(args[0].acceptedQuoteId);
          if (!offered || offered.key!==quoteKey(args[0]) || Date.now()>offered.expires) {
            return {ok:false,code:'REVALIDATION_REQUIRED'};
          }
        }
        const adapter=factory.createSyntheticAddonsAdapter({evPilotEnabled:evEnabled});
        const stateBefore=read(ADDKEY,factory.createSeedState);
        for (const prior of stateBefore.bookings.filter(x => x.linkedParkingId)) {
          const parking=driverBookings.find(x => x.id===prior.linkedParkingId);
          if (parking && parking.status==='cancelled' && prior.bookingStatus!=='cancelled') await adapter.cancelFullBooking(prior.id);
        }
        const result=await adapter[method](...args);
        if (method==='getContext') result.linkedParking=b || null;
        if (method==='quoteBookingWithAddons' && result.ok) {
          lockParkingTotal(result.quote,b);
          offeredQuotes.set(result.quote.quoteId,{key:quoteKey(args[0]),expires:Date.now()+300000});
        }
        if (method==='confirmBookingWithAddons' && result.ok && b) {
          const state=read(ADDKEY,factory.createSeedState);
          const generatedId=result.booking.id;
          const booking=state.bookings.find(x => x.id===generatedId);
          booking.id=b.id; booking.bookingCode=b.bookingCode; booking.linkedParkingId=b.id;
          booking.parkingSubtotalArs=Number(b.totalAmount); booking.grandTotalArs=booking.parkingSubtotalArs+booking.addonsSubtotalArs;
          booking.plate=b.vehicleSnapshot.plate; booking.startsAt=b.startsAt; booking.endsAt=b.endsAt;
          state.serviceOrders.forEach(o => {if(o.bookingId===generatedId){o.bookingId=b.id;o.bookingCode=b.bookingCode;}});
          state.evSessions.forEach(o => {if(o.bookingId===generatedId){o.bookingId=b.id;o.bookingCode=b.bookingCode;}});
          Object.keys(state.idempotencyKeys).forEach(k => {if(state.idempotencyKeys[k]===generatedId) state.idempotencyKeys[k]=b.id;});
          write(ADDKEY,state); result.booking=booking;
        }
        if (method==='cancelFullBooking' && result.ok && driverBookings.some(x => x.id===args[0])) {
          const response=await fetch('/demo/parking-cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bookingId:args[0]})});
          const actual=await response.json();
          if (!actual.ok && actual.code!=='ALREADY_CANCELLED') {write(ADDKEY,stateBefore);return actual;}
        }
        return result;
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
      document.querySelectorAll('[data-extend-booking]').forEach(button => {
        const b=window.ParkFinderApp.getBookings().find(x => (x.bookingCode || x.id)===button.dataset.extendBooking);
        if (!b || !['garage-obelisco','garage-recoleta','garage-chacarita'].includes(b.garageId) || button.parentElement.querySelector('.academic-services-link')) return;
        const a=document.createElement('a');a.className='academic-services-link';a.href='/addons-module/?booking='+encodeURIComponent(b.uuid || b.id);
        a.textContent=window.ParkFinderApp.state.lang==='en'?'Optional services (simulated)':'Servicios opcionales (simulados)';
        button.parentElement.append(a);
      });
    });
    observer.observe(document.getElementById('bookingsModal'),{childList:true,subtree:true});
  }
})();
