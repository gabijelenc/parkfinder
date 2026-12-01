(function () {
  'use strict';
  const c=window.ParkFinderRuntimeConfig;
  let error=null, backendUrl=null, key=null;
  const mode=c && c.mode;
  if (!c || c.version!==1 || !['ACADEMIC_LOCAL','ONLINE_BETA'].includes(mode)) error='RUNTIME_CONFIGURATION_REQUIRED';
  if (mode==='ONLINE_BETA') {
    try {
      const u=new URL(c.backendUrl);
      // Fixed LOCAL_ONLY build policy for this sprint. No runtime flag relaxes it.
      if (!['127.0.0.1','localhost','[::1]'].includes(u.hostname) || !['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || u.pathname!='/api') throw new Error('LOCAL_BACKEND_REQUIRED');
      backendUrl=u.href.replace(/\/$/,'');key=c.publishableKey;
      if (typeof key!=='string' || !key) throw new Error('PUBLIC_KEY_REQUIRED');
      if (!key.startsWith('sb_publishable_')) {
        const p=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
        if (p.role!=='anon' || p.sub) throw new Error('PUBLIC_ANON_KEY_REQUIRED');
      }
    } catch (e) { error=e.message || 'INVALID_RUNTIME_CONFIGURATION'; }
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
  Object.defineProperty(window,'ParkFinderRuntime',{value:Object.freeze({mode,valid:!error,error,isOnline:mode==='ONLINE_BETA',isAcademic:mode==='ACADEMIC_LOCAL'&&!error,backendUrl,publishableKey:key,evEnabled:false,mercadoPagoEnabled:false,onlineServicesEnabled:false,failure}),writable:false,configurable:false});
  if(error)failure(error);
})();
