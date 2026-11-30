/* Optional CABA dataset binding for the isolated lab only. Existing adapters/rules unchanged. */
(function () {
  'use strict';
  const fixture=/*SERVICES_JSON*/;
  const factory=window.ParkFinderAddonsAdapter;
  if (!factory) return;
  const key='parkfinder_v3_addons_antigravity_v1';
  function hydrate() {
    let state=JSON.parse(localStorage.getItem(key) || 'null');
    if (!state || state.version!==2) state=factory.createSeedState();
    fixture.facilities.forEach(f => { if (!state.facilities[f.id]) state.facilities[f.id]=f; });
    Object.entries(fixture.facilityOfferings).forEach(([id,offers]) => {
      if (!state.facilityOfferings[id]) state.facilityOfferings[id]=offers;
    });
    fixture.chargers.forEach(c => { if (!state.chargers.some(x => x.id===c.id)) state.chargers.push(c); });
    localStorage.setItem(key,JSON.stringify(state));
  }
  const original=factory.createSyntheticAddonsAdapter;
  factory.createSyntheticAddonsAdapter=function (...args) {
    hydrate();
    const adapter=original(...args);
    const reset=adapter.resetDemoData;
    adapter.resetDemoData=async function (...resetArgs) {
      const result=await reset(...resetArgs);hydrate();return result;
    };
    return adapter;
  };
  hydrate();
})();
