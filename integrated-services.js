/* Services attached to the native parking booking. Server quotes/roles/amounts are authoritative. */
(function(){
'use strict';const rt=window.ParkFinderRuntime;if(!rt||!rt.valid||!rt.isOnline)return;
const sb=()=>window.ParkFinderSupabase.getNativeClient(),en=()=>document.documentElement.lang==='en';
const tr=(a,b)=>en()?b:a,esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'ARS '+Number(n||0).toLocaleString(en()?'en-US':'es-AR');let catalogPromise,catalogData=null;const sessions=new Map();
async function rpc(name,args={}){try{const r=await sb().rpc(name,args);return r.error?{ok:false,code:r.error.message||r.error.code}:r.data;}catch(_){return {ok:false,code:'NETWORK_ERROR'};}}
async function catalog(){if(!catalogPromise)catalogPromise=rpc('pf_services_catalog').then(r=>{if(!r?.ok){catalogPromise=null;throw Error('SERVICES_UNAVAILABLE');}catalogData=r;return r;});return catalogPromise;}
const messages={SERVICE_RESOURCE_FULL:['No quedan turnos para ese servicio. Elegí otro o continuá sin servicios.','No service slots remain. Choose another service or continue without services.'],SERVICE_DURATION_EXCEEDS_STAY:['La estadía no alcanza para los servicios elegidos.','The stay is too short for the selected services.'],EV_VEHICLE_INCOMPATIBLE:['El perfil eléctrico, conector o altura no es compatible con el vehículo y cargador elegidos.','The EV profile, connector or height is incompatible with the vehicle and charger.'],SERVICE_CONSENT_REQUIRED:['Aceptá los consentimientos requeridos.','Accept the required consents.'],SERVICE_QUOTE_EXPIRED:['La cotización de servicios venció. Volvé a cotizar.','The service quote expired. Request it again.'],ACTIVE_SERVICE_IN_PROGRESS:['Hay un lavado o carga EV en curso. El operador debe finalizarlo o interrumpirlo antes de cancelar o cerrar la reserva.','A wash or EV session is in progress. The operator must finish or interrupt it before cancellation or checkout.']};
function error(code){for(const [key,labels] of Object.entries(messages))if(String(code).includes(key))return en()?labels[1]:labels[0];return tr('No se pudo completar la operación. Revisá la selección y reintentá.','Could not complete the operation. Check the selection and try again.');}
function breakdown(b){if(!b?.services?.length)return '';return '<section class="booking-service-summary"><strong>'+tr('Servicios de esta reserva · simulados','Services on this booking · simulated')+'</strong>'+b.services.map(i=>'<div>'+esc(i.label)+' · '+esc(statusLabel(i.status||'reserved'))+' · '+money(i.amount)+(i.estimatedKwh!=null?' · ~'+esc(i.estimatedKwh)+' kWh':'')+'</div>').join('')+'<div>'+tr('Estacionamiento: ','Parking: ')+money(b.parkingAmount??b.totalAmount)+' · '+tr('Servicios: ','Services: ')+money(b.servicesTotal)+'</div>'+(b.servicesReversed?'<div>'+tr('Reversión simulada de servicios: ','Simulated service reversal: ')+money(b.servicesReversed)+'</div>':'')+'<small>'+tr('Sin cobros reales. La extensión modifica solo el estacionamiento; no amplía los servicios.','No real charges. Extensions change parking only and do not extend services.')+'</small></section>';}
async function mount(container,hold,garage,vehicle){
 const slot=container.querySelector('#integratedServices');if(!slot)return;if(!hold){slot.textContent=tr('Elegí un vehículo para consultar servicios.','Choose a vehicle to view services.');return;}
 let s=sessions.get(hold.id);if(!s){s={codes:[],profile:'',access:false,movement:false,quote:null,ticket:0};sessions.set(hold.id,s);}const btn=container.querySelector('#reserveConfirmBtn');if(btn)btn.disabled=true;
 slot.textContent=tr('Consultando lavado y carga EV…','Loading wash and EV services…');
 let cat;try{cat=await catalog();}catch(_){slot.textContent=error('SERVICES_UNAVAILABLE');return;}if(!slot.isConnected)return;
 const offers=cat.offers.filter(o=>o.facility_id===hold.facilityId);
 const type=vehicle?.vehicle_type || hold.vehicleSnapshot?.vehicle_type;
 const height=vehicle?.height_m ?? hold.vehicleSnapshot?.height_m;
 function compatibleProfiles(charger){
   const m=charger.meta;
   if(!m.supportedVehicleTypes.includes(type) || (height!=null && Number(height)>m.maxHeightM)) return [];
   return Object.entries(cat.profiles).filter(([,p])=>
     p.vehicleType===type && ['bev','phev'].includes(p.powertrain) &&
     (p.connectorType===m.connectorType || (p.connectorType==='ccs2' && m.connectorType==='type2')) &&
     (m.currentType==='DC'?p.maxDcKw:p.maxAcKw)>0);
 }
 const washes=offers.filter(o=>!o.code.startsWith('ev:') && o.meta.supportedVehicles.includes(type));
 const chargers=offers.filter(o=>o.code.startsWith('ev:') && compatibleProfiles(o).length);
 function picker(id,title,choices,none,describe){
   if(!choices.length)return '';
   const selected=choices.find(o=>s.codes.includes(o.code))?.code || '';
   const options=[{code:'',title:none},...choices.map(o=>({code:o.code,...describe(o)}))];
   return '<fieldset class="svc-group" id="'+id+'"><legend>'+esc(title)+'</legend>'+
     options.map(o=>'<label class="svc-choice"><input type="radio" name="'+id+'" value="'+esc(o.code)+'"'+(o.code===selected?' checked':'')+'>'+
       '<span>'+esc(o.title)+(o.detail?'<small>'+esc(o.detail)+'</small>':'')+'</span></label>').join('')+'</fieldset>';
 }
 const selectedCode=id=>slot.querySelector('#'+id+' input:checked')?.value || '';
 slot.innerHTML='<h4>'+tr('Servicios opcionales','Optional services')+'</h4>'+
   '<div class="svc-options">'+picker('bookingWash',tr('Lavado y limpieza','Wash and cleaning'),washes,tr('Sin lavado','No wash'),o=>({title:o.label,detail:money(Math.round(o.amount*o.meta.vehiclePriceFactors[type]))+' · '+o.duration+' min'}))+
   picker('bookingEv',tr('Carga eléctrica','EV charging'),chargers,tr('Sin carga','No charging'),o=>({title:o.meta.nominalKw+' kW',detail:o.meta.connectorType.toUpperCase()+' · '+o.meta.currentType}))+'</div>'+
   (offers.some(o=>o.code.startsWith('ev:'))&&!chargers.length?'<small>'+tr('Sin cargadores compatibles para este vehículo.','No compatible chargers for this vehicle.')+'</small>':'')+
   '<label class="svc-picker" id="bookingEvProfileField" hidden>'+tr('Perfil de tu vehículo eléctrico','Your electric vehicle profile')+'<select id="bookingEvProfile"></select></label>'+
   '<div id="bookingServiceQuote" role="status" aria-live="polite"></div><div id="bookingServiceConsents"></div>'+
   '<button class="btn btn-secondary btn-sm" type="button" id="serviceRequote" hidden>'+tr('Volver a cotizar','Refresh quote')+'</button>';
 const ev=slot.querySelector('#bookingEv'), profile=slot.querySelector('#bookingEvProfile'), retry=slot.querySelector('#serviceRequote');
 function updateProfiles(){
   const charger=chargers.find(o=>o.code===selectedCode('bookingEv'));
   profile.parentElement.hidden=!charger;
   const profiles=charger?compatibleProfiles(charger):[];
   profile.innerHTML='<option value="">'+tr('Elegí tu perfil','Choose your profile')+'</option>'+profiles.map(([key,p])=>
     '<option value="'+esc(key)+'">'+esc((p.powertrain==='bev'?tr('Eléctrico','Electric'):tr('Híbrido enchufable','Plug-in hybrid'))+' · '+p.connectorType.toUpperCase()+' · '+p.batteryKwh+' kWh')+'</option>').join('');
   profile.value=profiles.some(([key])=>key===s.profile)?s.profile:'';
 }
 updateProfiles();
 function ready(){return !!s.quote?.ok&&(!s.quote.requiresAccessConsent||s.access)&&(!s.quote.requiresMovementConsent||s.movement)&&Date.parse(hold.holdExpiresAt)>Date.now()&&Date.parse(s.quote.expiresAt)>Date.now();}
 function toggle(){if(btn&&btn.isConnected)btn.disabled=!ready();}
 async function quote(){const ticket=++s.ticket;s.quote=null;if(btn)btn.disabled=true;const status=slot.querySelector('#bookingServiceQuote');status.textContent=tr('Cotizando…','Quoting…');s.codes=[selectedCode('bookingWash'),selectedCode('bookingEv')].filter(Boolean);s.profile=profile.value;s.access=false;s.movement=false;
  retry.hidden=true;
  slot.querySelector('#bookingServiceConsents').replaceChildren();
  if(selectedCode('bookingEv') && !s.profile){status.textContent=tr('Elegí el perfil que corresponde a tu vehículo para ver el precio de la carga.','Choose the profile matching your vehicle to see the charging price.');return;}
  const r=await rpc('pf_quote_booking_services',{p_booking_id:hold.id,p_codes:s.codes,p_ev_profile:s.profile});if(ticket!==s.ticket||!slot.isConnected)return;s.quote=r;
  if(!r?.ok){retry.hidden=false;status.textContent=error(r?.code);slot.querySelector('#bookingServiceConsents').replaceChildren();toggle();return;}
  const line=(label,value)=>'<div class="svc-line"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
  status.innerHTML=line(tr('Estacionamiento','Parking'),money(r.parkingTotal))+r.items.map(i=>
    line(i.label+(i.estimatedKwh!=null?' · ~'+i.estimatedKwh+' kWh':''),money(i.amount))).join('')+
    '<div class="svc-line svc-total" id="bookingGrandTotal"><span>'+tr('Total de la reserva','Booking total')+'</span><strong>'+money(r.grandTotal)+'</strong></div>';
  setTimeout(()=>{if(ticket===s.ticket && slot.isConnected && s.quote===r){retry.hidden=false;toggle();}},Math.max(0,Date.parse(r.expiresAt)-Date.now()+20));
  slot.querySelector('#bookingServiceConsents').innerHTML=(r.requiresAccessConsent?'<label class="svc-consent"><input id="serviceConsentAccess" type="checkbox">'+tr('Autorizo el acceso al interior del vehículo para este servicio.','I consent to interior access for this service.')+'</label>':'')+(r.requiresMovementConsent?'<label class="svc-consent"><input id="serviceConsentMovement" type="checkbox">'+tr('Autorizo que trasladen mi vehículo al sector de lavado o carga.','I authorize moving my vehicle to the wash or charging area.')+'</label>':'');
  slot.querySelector('#serviceConsentAccess')?.addEventListener('change',e=>{s.access=e.target.checked;toggle();});slot.querySelector('#serviceConsentMovement')?.addEventListener('change',e=>{s.movement=e.target.checked;toggle();});toggle();
 }
 ev?.addEventListener('change',updateProfiles);
 for(const id of ['bookingWash','bookingEv','bookingEvProfile'])slot.querySelector('#'+id)?.addEventListener('change',quote);slot.querySelector('#serviceRequote').onclick=quote;await quote();
}
async function confirm(hold,method){const s=sessions.get(hold.id);if(!s?.quote?.ok)return {ok:false,code:'SERVICE_QUOTE_REQUIRED'};if(Date.parse(s.quote.expiresAt)<=Date.now())return {ok:false,code:'SERVICE_QUOTE_EXPIRED'};return rpc('pf_confirm_booking_with_services',{p_booking_id:hold.id,p_quote_id:s.quote.quoteId,p_payment_method:method,p_consent_access:s.access,p_consent_movement:s.movement});}
function merge(b,p){if(!p)return b;return {...b,services:p.items,servicesTotal:Number(p.servicesTotal),servicesReversed:Number(p.reversedAmount),servicesRetained:Number(p.retainedAmount)};}
function operatorHtml(p){if(!p)return '';return '<section class="booking-service-summary"><strong>'+tr('Lavado y EV · simulados','Wash and EV · simulated')+'</strong>'+p.items.map(i=>'<div class="online-row"><span>'+esc(i.label)+' · '+esc(statusLabel(i.status))+' · '+money(i.amount)+'</span><span>'+esc(i.startsAt)+' → '+esc(i.endsAt)+'</span><div class="online-actions">'+(i.status==='reserved'?'<button class="btn btn-secondary" data-service-status="in_progress" data-order="'+esc(i.id)+'">'+tr('Iniciar','Start')+'</button><button class="btn btn-secondary" data-service-status="cancelled" data-order="'+esc(i.id)+'">'+tr('Cancelar servicio','Cancel service')+'</button>':'')+(i.status==='in_progress'?'<button class="btn btn-primary" data-service-status="completed" data-order="'+esc(i.id)+'">'+tr('Finalizar','Finish')+'</button><button class="btn btn-secondary" data-service-status="interrupted" data-order="'+esc(i.id)+'">'+tr('Interrumpir y prorratear (simulado)','Interrupt and prorate (simulated)')+'</button>':'')+'</div></div>').join('')+'<p>'+tr('Servicios originales: ','Original service total: ')+money(p.servicesTotal)+' · '+tr('Revertido (simulado): ','Reversed (simulated): ')+money(p.reversedAmount)+'</p></section>';}
function capabilities(garage){const offers=(catalogData?.offers||[]).filter(o=>o.facility_id===(garage?.uuid||garage?.facilityId));return {wash:offers.some(o=>!o.code.startsWith('ev:')),ev:offers.some(o=>o.code.startsWith('ev:'))};}
function matchesFilters(garage,filters){const c=capabilities(garage);return (!filters.amenities.evCharging||c.ev)&&(!filters.additionalServices||c.wash);}
function serviceFiltersHtml(filters){const ready=!!catalogData;return '<fieldset class="service-filter-options"><legend>'+tr('Servicios adicionales','Additional services')+'</legend><label><input type="checkbox" id="filterEvCharging"'+(filters.amenities.evCharging?' checked':'')+(ready?'':' disabled')+'> ⚡ '+tr('Carga EV','EV charging')+'</label><label><input type="checkbox" id="filterAdditionalServices"'+(filters.additionalServices?' checked':'')+(ready?'':' disabled')+'> '+tr('Lavado y limpieza','Wash and cleaning')+'</label><small>'+tr(ready?'Mostramos cocheras que ofrecen estos servicios. El cupo se confirma al reservar.':'Consultando servicios…',ready?'Show garages offering these services. Availability is confirmed when booking.':'Loading services…')+'</small></fieldset>';}
function statusLabel(value){const labels={reserved:['Reservado','Reserved'],in_progress:['En curso','In progress'],completed:['Finalizado','Completed'],interrupted:['Interrumpido','Interrupted'],cancelled:['Cancelado','Cancelled']};return labels[value]?tr(...labels[value]):value;}
function evMarkerHtml(garage){if(!capabilities(garage).ev)return '';const label=tr('Carga EV simulada; cupo sujeto a cotización','Simulated EV charging; availability checked at checkout');return '<span class="ev-map-bolt" role="img" aria-label="'+esc(label)+'" title="'+esc(label)+'">⚡</span>';}
function badgesHtml(garage){const c=capabilities(garage);if(!c.wash&&!c.ev)return '';return '<div class="service-capabilities" aria-label="'+tr('Servicios opcionales simulados','Optional simulated services')+'">'+(c.wash?'<span class="service-capability service-capability-wash"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12Z" fill="none" stroke="currentColor" stroke-width="2"/></svg>'+tr('Lavado','Wash')+'</span>':'')+(c.ev?'<span class="service-capability service-capability-ev"><span aria-hidden="true">⚡</span> '+tr('Carga EV','EV charging')+'</span>':'')+'<span class="service-capability-note">'+tr('Opcionales · simulados','Optional · simulated')+'</span></div>';}
document.addEventListener('DOMContentLoaded',async()=>{if(!document.getElementById('resultsList'))return;try{await catalog();window.ParkFinderApp?.renderResults(false,true);document.dispatchEvent(new Event('parkfinder:service-catalog-ready'));}catch(_){/* Checkout reports service availability; do not invent offers. */}});
window.ParkFinderBookingServices=Object.freeze({catalog,mount,confirm,breakdown,error,rpc,merge,operatorHtml,capabilities,evMarkerHtml,badgesHtml,matchesFilters,serviceFiltersHtml,statusLabel});
})();
