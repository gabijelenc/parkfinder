/* Native online controllers. No academic actor, storage adapter, or business-response mock. */
(function () {
 'use strict';
 const rt=window.ParkFinderRuntime;
 if(!rt || !rt.isOnline || !rt.valid)return;
 const sb=()=>window.ParkFinderSupabase.getNativeClient();
 const isOp=location.pathname.includes('/operator-panel/');
 const isServices=location.pathname.includes('/addons-module/');
 if(isServices && rt.onlineServicesEnabled)return; // Existing simulator owns this authenticated route.
 const esc=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let context=null,bookings=[],selected=null;
 const en=()=> (localStorage.getItem('parkfinder.v3.lang')||localStorage.getItem('parkfinder.v2.lang'))==='en';
 const text=(es,eng)=>en()?eng:es;
 async function rpc(name,args){const r=await sb().rpc(name,args||{});return r.error?{ok:false,code:r.error.message||r.error.code||'NETWORK_ERROR'}:r.data;}
 function bookingStatus(key){const labels={pending_payment:['Por confirmar','Awaiting confirmation'],confirmed:['Confirmada','Confirmed'],checked_in:['En estadía','Checked in'],completed:['Finalizada','Completed'],cancelled:['Cancelada','Cancelled'],expired:['Vencida','Expired'],no_show:['Sin ingreso','No show']};return labels[key]?text(...labels[key]):text('Estado pendiente de actualización','Status awaiting update');}
 function operationError(code){const labels={INVALID_QR:['Credencial incorrecta. Revisá el código e intentá nuevamente.','Incorrect credential. Check the code and try again.'],QR_REVOKED:['Esta credencial fue anulada.','This credential has been revoked.'],QR_EXPIRED:['Esta credencial venció.','This credential has expired.'],FOREIGN_FACILITY:['No tenés acceso a esta cochera.','You do not have access to this garage.'],INVALID_TRANSITION:['Esta acción no está disponible para el estado actual de la reserva.','This action is not available for the current booking status.']};return labels[code]?text(...labels[code]):text('No se pudo completar la operación. Revisá los datos y reintentá.','Could not complete the operation. Check the details and try again.');}
 function prefs(){document.documentElement.lang=en()?'en':'es';const theme=localStorage.getItem('parkfinder.v3.theme')||localStorage.getItem('parkfinder.v2.theme')||'light';document.documentElement.dataset.theme=theme;document.body.classList.toggle('dark',theme==='dark');}
 function shell(content){
  prefs();document.getElementById('app').innerHTML='<main class="online-shell"><header class="online-actions"><a href="/">parkFinder</a><strong>'+text(isOp?'Panel de operador':'Servicios',isOp?'Operator panel':'Services')+'</strong><button id="onlineLang" class="btn btn-secondary">ES / EN</button><button id="onlineTheme" class="btn btn-secondary">'+text('Tema','Theme')+'</button><button id="onlineLogout" class="btn btn-secondary">'+text('Cerrar sesión','Log out')+'</button></header><p>'+text('Modo demostración · Sin cobros reales','Demo mode · No real charges')+'</p><div id="onlineStatus" role="status" aria-live="polite"></div>'+content+'</main>';
  document.getElementById('onlineLang').onclick=()=>{const lang=en()?'es':'en';localStorage.setItem('parkfinder.v3.lang',lang);localStorage.setItem('parkfinder.v2.lang',lang);load();};
  document.getElementById('onlineTheme').onclick=()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('parkfinder.v3.theme',t);localStorage.setItem('parkfinder.v2.theme',t);prefs();};
  document.getElementById('onlineLogout').onclick=async()=>{await sb().auth.signOut();clearTokens();load();};
 }
 function status(message){document.getElementById('onlineStatus').textContent=message;}
 function clearTokens(){Object.keys(sessionStorage).filter(k=>k.startsWith('parkfinder.online.qr.')).forEach(k=>sessionStorage.removeItem(k));}
 function login(){shell('<form id="onlineLogin"><label>'+text('Correo','Email')+'<input id="onlineEmail" type="email" autocomplete="username" required></label><label>'+text('Contraseña','Password')+'<input id="onlinePassword" type="password" autocomplete="current-password" required></label><button class="btn btn-primary">'+text('Ingresar','Sign in')+'</button></form>');document.getElementById('onlineLogin').onsubmit=async e=>{e.preventDefault();const r=await sb().auth.signInWithPassword({email:document.getElementById('onlineEmail').value,password:document.getElementById('onlinePassword').value});if(r.error)status(text('No se pudo iniciar sesión.','Sign-in failed.'));else load();};}
 async function load(){
  try {
   const session=(await sb().auth.getSession()).data.session;
   if(!session){login();return;}
   if(isServices){const r=await rpc('pf_get_my_bookings');if(!r.ok)throw new Error(r.code);shell('<h1>'+text('Servicios simulados','Simulated services')+'</h1><p>'+text('Lavado y EV se mantienen disponibles únicamente en ACADEMIC_LOCAL. En la beta online no se contratan ni se comparten estados simulados. La reserva de estacionamiento permanece en SQL.','Wash and EV remain available only in ACADEMIC_LOCAL. The online beta does not sell services or share simulated states. Parking reservations remain in SQL.')+'</p><ul>'+((r.bookings||[]).map(b=>'<li>'+esc(b.bookingCode)+' · ARS '+esc(b.totalAmount)+' · '+esc(b.status)+'</li>').join(''))+'</ul>');return;}
   context=await rpc('pf_operator_context');
   if(!context.ok){shell('<h1>'+text('Acceso no autorizado','Access denied')+'</h1><p>'+text('Esta cuenta no tiene permisos de operador.','This account has no operator permission.')+'</p>');return;}
   if(!context.facilities.length){shell('<h1>'+text('Panel de operador','Operator panel')+'</h1><p>'+text('Tu cuenta es de operador, pero todavía no tiene cocheras asignadas. Contactá al administrador.','Your operator account has no assigned garages yet. Contact the administrator.')+'</p>');return;}
   selected=selected || (context.facilities[0]&&context.facilities[0].id);
   const r=await rpc('pf_operator_list_bookings',{p_facility_id:selected});if(!r.ok)throw new Error(r.code);bookings=r.bookings;
   const serviceData=await rpc('pf_my_booking_services',{p_facility_id:selected});if(!serviceData.ok)throw new Error(serviceData.code);
   bookings=bookings.map(b=>({...b,servicePackage:serviceData.packages.find(p=>p.bookingId===b.id)}));
   shell('<label>'+text('Instalación asignada','Assigned facility')+'<select id="onlineFacility">'+context.facilities.map(f=>'<option value="'+esc(f.id)+'"'+(f.id===selected?' selected':'')+'>'+esc(f.name)+'</option>').join('')+'</select></label><h1>'+text('Reservas de la cochera','Facility bookings')+'</h1><p>'+text('Gestioná las reservas, entradas, salidas y servicios de tus cocheras.','Manage bookings, arrivals, departures and services for your garages.')+'</p><div class="online-list">'+bookings.map(b=>'<article class="online-row" data-booking="'+esc(b.id)+'"><strong>'+esc(b.bookingCode)+'</strong><span>'+esc(bookingStatus(b.status))+' · '+esc(b.plate)+' · ARS '+esc(Number(b.totalAmount)+Number(b.servicePackage?.servicesTotal||0))+'</span><span>'+text('Estacionamiento: ','Parking: ')+esc(b.totalAmount)+' · '+text('Servicios: ','Services: ')+esc(b.servicePackage?.servicesTotal||0)+'</span><span>'+esc(b.startsAt)+' → '+esc(b.endsAt)+'</span><label>'+text('Credencial de acceso','Access credential')+'<input type="password" autocomplete="off" data-qr="'+esc(b.id)+'"></label><div class="online-actions"><button class="btn btn-secondary" data-op="validate" data-id="'+esc(b.id)+'">'+text('Validar QR','Validate QR')+'</button><button class="btn btn-primary" data-op="check_in" data-id="'+esc(b.id)+'">Check-in</button><button class="btn btn-primary" data-op="check_out" data-id="'+esc(b.id)+'">Check-out</button></div>'+(window.ParkFinderBookingServices?window.ParkFinderBookingServices.operatorHtml(b.servicePackage):'')+'</article>').join('')+'</div>');
   document.getElementById('onlineFacility').onchange=e=>{selected=e.target.value;load();};
   document.querySelectorAll('[data-service-status]').forEach(button=>button.onclick=async()=>{button.disabled=true;const result=await rpc('pf_operator_service_transition',{p_order_id:button.dataset.order,p_status:button.dataset.serviceStatus});if(result.ok)await load();else{button.disabled=false;status(window.ParkFinderBookingServices.error(result.code));}});
   document.querySelectorAll('[data-op]').forEach(button=>button.onclick=async()=>{button.disabled=true;const id=button.dataset.id;const token=document.querySelector('[data-qr="'+id+'"]').value;const action=button.dataset.op;const result=await rpc('pf_operator_'+(action==='validate'?'validate_qr':action),{p_booking_id:id,p_token:token});if(action!=='validate'&&result.ok)await load();else button.disabled=false;status(result.ok?(action==='validate'?text('Credencial válida.','Valid access credential.') : text('Reserva actualizada: ','Booking updated: ')+bookingStatus(result.status)):(window.ParkFinderBookingServices&&String(result.code).includes('SERVICE')?window.ParkFinderBookingServices.error(result.code):operationError(result.code)));});
  } catch(e){shell('<h1>'+text('No se pudo cargar la operación','Could not load operation')+'</h1>');status(text('Recargá la página para volver a intentarlo.','Reload the page to try again.'));}
 }
 document.addEventListener('DOMContentLoaded',async()=>{
  const style=document.createElement('link');style.rel='stylesheet';style.href='/online-module.css';document.head.appendChild(style);
  sb().auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')clearTokens();});
  if(isOp||isServices){await window.ParkFinderSupabase.init();load();}

 });
})();
