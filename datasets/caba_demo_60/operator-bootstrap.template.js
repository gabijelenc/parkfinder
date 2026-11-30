/* Additional synthetic actors/facility definitions, using the approved adapter contract. */
(function () {
  'use strict';
  const fixture=/*OPERATOR_JSON*/;
  function install(factory,key,method,operator) {
    if (!factory) return;
    function hydrate() {
      let state=JSON.parse(localStorage.getItem(key) || 'null');
      if (!state) state=factory.createSeedState();
      fixture.operators.forEach(actor => {
        if (!state.actors[actor.key]) state.actors[actor.key]=actor;
        if (operator && !state.facilities[actor.facility.id]) state.facilities[actor.facility.id]=actor.facility;
      });
      localStorage.setItem(key,JSON.stringify(state));
    }
    const original=factory[method];
    factory[method]=function (...args) {
      hydrate();const adapter=original(...args);const reset=adapter.resetDemoData;
      adapter.resetDemoData=async function (...args) {const result=await reset(...args);hydrate();return result;};
      return adapter;
    };
    hydrate();
  }
  install(window.ParkFinderOperatorAdapter,'parkfinder_v3_operator_antigravity_v1','createSyntheticOperatorAdapter',true);
  install(window.ParkFinderAddonsAdapter,'parkfinder_v3_addons_antigravity_v1','createSyntheticAddonsAdapter',false);
})();
