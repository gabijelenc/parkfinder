(function () {
  'use strict';
  const c=window.ParkFinderRuntimeConfig, policy=window.ParkFinderBuildPolicy;
  let error=null, backendUrl=null, key=null;
  const mode=c && c.mode, deployment=c && (c.deployment || 'LOCAL');
  if(policy && Array.isArray(policy.allowedOrigins))Object.freeze(policy.allowedOrigins);
  const loopback=host=>['127.0.0.1','localhost','[::1]'].includes(host);
  if (!c || c.version!==1 || !['ACADEMIC_LOCAL','ONLINE_BETA'].includes(mode)) error='RUNTIME_CONFIGURATION_REQUIRED';
  if (!policy || policy.version!==1 || !['LOCAL_ONLY','HOSTED'].includes(policy.profile)) error='BUILD_POLICY_REQUIRED';
  if (!error && !['LOCAL','HOSTED'].includes(deployment)) error='INVALID_DEPLOYMENT_PROFILE';
  if (!error && mode==='ACADEMIC_LOCAL' && (policy.profile!=='LOCAL_ONLY' || deployment!=='LOCAL')) error='ACADEMIC_MODE_NOT_ALLOWED';
  if (!error && mode==='ONLINE_BETA') {
    try {
      const u=new URL(c.backendUrl);
      if (u.username || u.password || u.search || u.hash) throw new Error('INVALID_BACKEND_URL');
      if (policy.profile==='LOCAL_ONLY') {
        if (deployment!=='LOCAL' || !loopback(u.hostname) || !loopback(location.hostname) || !['http:','https:'].includes(u.protocol) || u.pathname!='/api') throw new Error('LOCAL_BACKEND_REQUIRED');
      } else {
        if (deployment!=='HOSTED' || u.protocol!=='https:' || location.protocol!=='https:') throw new Error('HOSTED_HTTPS_REQUIRED');
        if (!Array.isArray(policy.allowedOrigins) || !policy.allowedOrigins.includes(location.origin)) throw new Error('FRONTEND_ORIGIN_NOT_ALLOWED');
        if (u.href.replace(/\/$/,'')!==policy.backendUrl) throw new Error('BACKEND_ORIGIN_NOT_ALLOWED');
      }
      backendUrl=u.href.replace(/\/$/,'');key=c.publishableKey;
      if (typeof key!=='string' || !key || key.includes('REPLACE_BEFORE_RELEASE') || key.includes('REVIEW_ONLY')) throw new Error('PUBLIC_KEY_REQUIRED');
      if(key.startsWith('sb_secret_'))throw new Error('PUBLIC_PUBLISHABLE_KEY_REQUIRED');
      if (!key.startsWith('sb_publishable_')) {
        const p=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
        if (p.role!=='anon' || p.sub) throw new Error('PUBLIC_ANON_KEY_REQUIRED');
      }
    } catch(e) { error=e.message || 'INVALID_RUNTIME_CONFIGURATION'; }
  }
  function failure(code) {
    function show() {
      let el=document.getElementById('online-runtime-error');
      if(el)return; // Preserve the first configuration error instead of replacing it with a downstream client error.
      if (!el) { el=document.createElement('section');el.id='online-runtime-error';el.setAttribute('role','alert');el.tabIndex=0;el.style.cssText='position:fixed;inset:0;z-index:100000;background:Canvas;color:CanvasText;padding:2rem;overflow:auto';document.body.appendChild(el); }
      el.textContent='Conexión online no disponible / Online connection unavailable. No se creó ninguna reserva / No reservation was created. '+code;
      [...document.body.children].forEach(n=>{if(n!==el)n.inert=true;});
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show,{once:true});else show();
  }
  Object.defineProperty(window,'ParkFinderRuntime',{value:Object.freeze({mode,deployment,buildProfile:policy&&policy.profile,valid:!error,error,isOnline:mode==='ONLINE_BETA',isAcademic:mode==='ACADEMIC_LOCAL'&&!error,backendUrl,publishableKey:key,evEnabled:mode==='ONLINE_BETA',mercadoPagoEnabled:false,onlineServicesEnabled:mode==='ONLINE_BETA',emailRecoveryEnabled:false,failure}),writable:false,configurable:false});
  if(error)failure(error);
})();
