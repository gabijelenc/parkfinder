/* Authenticated academic simulator. No parking/payment/role writes, no external providers. */
(function () {
 'use strict';
 const rt=window.ParkFinderRuntime;
 if(!rt || !rt.isOnline || !rt.valid || !rt.onlineServicesEnabled)return;
 let client,userId,operator=false,assigned=[];
 const key=()=> 'parkfinder.hosted.services.v1.'+userId;
 const factory=()=>window.ParkFinderAddonsAdapter;
 const fail=code=>({ok:false,code,simulated:true});
 function gate(message){const app=document.getElementById('app');app.replaceChildren();const main=document.createElement('main');main.className='online-shell';const p=document.createElement('p');p.textContent=message;const a=document.createElement('a');a.href='/';a.textContent='Volver a ParkFinder / Back to ParkFinder';main.append(p,a);app.append(main);}
 async function permissions(){
  const session=(await client.auth.getSession()).data.session;
  if(!session || session.user.id!==userId)throw new Error('SESSION_REQUIRED');
  const roles=await client.from('user_roles').select('role').eq('user_id',userId);
  if(roles.error)throw new Error('SESSION_OR_ROLE_UNAVAILABLE');
  operator=(roles.data||[]).some(x=>x.role==='operator');assigned=[];
  if(operator){const r=await client.rpc('pf_operator_context');if(r.error || !r.data.ok)throw new Error('OPERATOR_REQUIRED');assigned=r.data.facilities.map(f=>f.slug.startsWith('garage-')?f.slug.replace('garage-','fac-'):f.slug);}
 }
 function seed(){
  const s=factory().createSeedState(),f=window.ParkFinderHostedServiceFixture;
  if(f){f.facilities.forEach(x=>{s.facilities[x.id]=x;});Object.assign(s.facilityOfferings,f.facilityOfferings);s.chargers.push(...f.chargers);}
  return s;
 }
 function bind(state){
  const previous=state.actors && state.actors[state.activeActorKey];const selected=previous && assigned.includes(previous.activeFacilityId)?previous.activeFacilityId:assigned[0];
  const actor=facility=>({id:'academic-simulator',email:'simulation@example.invalid',fullName:operator?'Operador autenticado · simulación':'Conductor autenticado · simulación',role:operator?'operator':'driver',assignedFacilityIds:assigned,activeFacilityId:facility,simulatedAuth:false});
  state.actors=operator?Object.fromEntries(assigned.map(id=>['hosted-'+id,actor(id)])):{'hosted-driver':actor(null)};
  state.activeActorKey=operator?'hosted-'+selected:'hosted-driver';return state;
 }
 function prepare(reset){
  let state;
  if(!reset){try{state=JSON.parse(localStorage.getItem(key()));}catch(_){throw new Error('INVALID_LOCAL_SIMULATION_STATE');}}
  if(!state)state=seed();
  if(state.version!==2)throw new Error('INVALID_LOCAL_SIMULATION_STATE');
  localStorage.setItem(key(),JSON.stringify(bind(state)));
 }
 const opMethods=new Set(['listFacilityServiceOrders','transitionServiceOrderStatus','updateFacilityServiceCatalog','logServiceIncident','listFacilityEvOperations','setChargerOperationalStatus','updateChargerTariff','startEvChargingSession','completeEvChargingSession','interruptEvChargingSession','logEvIncident']);
 async function initialize(){
  try{
   const sb=window.ParkFinderSupabase;const init=await sb.init({skipProbe:true});client=sb.getNativeClient();
   if(!init.session){gate('Ingresá con tu cuenta de ParkFinder para abrir el simulador. / Sign in with your ParkFinder account.');return false;}
   userId=init.session.user.id;await permissions();prepare(false);
   const original=factory().createSyntheticAddonsAdapter({storageKey:key(),evPilotEnabled:true});const wrapper={adapterName:'AuthenticatedExistingAcademicSimulator',isSimulated:true};
   for(const [name,value] of Object.entries(original)){
    if(typeof value!=='function'){wrapper[name]=value;continue;}
    wrapper[name]=async(...args)=>{
     try{
      const session=(await client.auth.getSession()).data.session;if(!session || session.user.id!==userId)return fail('SESSION_REQUIRED');
      if(name==='setSimulatedActor'){await permissions();if(!operator || !assigned.some(id=>'hosted-'+id===args[0]))return fail('ADMINISTRATIVE_ROLE_REQUIRED');}
      if(opMethods.has(name)){await permissions();if(!operator || !assigned.includes(args[0]))return fail('UNAUTHORIZED_ROLE');}
      if(name==='resetDemoData'){prepare(true);return factory().createSyntheticAddonsAdapter({storageKey:key(),evPilotEnabled:true}).getContext();}
      prepare(false);const adapter=factory().createSyntheticAddonsAdapter({storageKey:key(),evPilotEnabled:true});return await adapter[name](...args);
     }catch(_){return fail('SIMULATION_UNAVAILABLE');}
    };
   }
   window.ParkFinderCustomAddonsAdapter=wrapper;client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.replace('/');});return true;
  }catch(_){gate('No se pudo validar la sesión. Volvé a ParkFinder e ingresá nuevamente. / Session validation failed.');return false;}
 }
 function decorate(){
  const app=document.getElementById('app');const banner=document.createElement('aside');banner.className='banner banner-info';banner.id='hosted-simulation-scope';banner.setAttribute('role','note');
  const en=document.documentElement.lang==='en';banner.textContent=en?'EV and wash academic simulator. Orders, availability, estimates and income are synthetic and LOCAL to this user/browser. This module does not create or cancel SQL parking reservations, collect money, or alter physical spaces.':'Simulador académico EV y lavado. Órdenes, disponibilidad, estimaciones e ingresos sintéticos LOCALES a este usuario/navegador. Este módulo no crea ni cancela reservas SQL, no cobra dinero ni altera plazas físicas.';
  const nav=document.createElement('nav');nav.className='online-actions';for(const [url,label] of [['/',en?'Parking and bookings':'Estacionamientos y reservas'],['/operator-panel/',en?'SQL operator':'Operador SQL']]){const a=document.createElement('a');a.href=url;a.textContent=label;nav.append(a);}const logout=document.createElement('button');logout.className='btn-outline';logout.textContent=en?'Log out':'Cerrar sesión';logout.onclick=()=>client.auth.signOut();nav.append(logout);app.prepend(nav,banner);
  app.querySelectorAll('[data-action="restore-operator"]').forEach(e=>{e.hidden=true;});
  if(!operator)app.querySelectorAll('[data-action="open-sim"]').forEach(e=>{e.hidden=true;});
  if(!operator)app.querySelectorAll('[data-action="nav"][data-tab="operator"]').forEach(e=>{e.hidden=true;});
  app.querySelectorAll('[data-action="confirm-booking"]').forEach(e=>{e.textContent=en?'Confirm local simulation':'Confirmar simulación local';});
 }
 window.ParkFinderHostedServices=Object.freeze({initialize,decorate,isOperator:()=>operator});
})();
