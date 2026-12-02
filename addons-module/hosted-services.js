/* Legacy hosted services URL now leads to the native integrated booking flow.
   Existing browser-local rehearsal data is retained, never imported as SQL orders. */
(function(){
 'use strict';const rt=window.ParkFinderRuntime;
 if(!rt||!rt.valid||!rt.isOnline)return;
 window.ParkFinderHostedServices=Object.freeze({
  initialize:async function(){location.replace('/?services=1');return false;},
  decorate:function(){},isOperator:function(){return false;}
 });
})();
