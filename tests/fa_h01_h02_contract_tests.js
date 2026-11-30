/* Offline tests for FA-H01/02. No network or provider/backend calls. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.env.PF_SOURCE_ROOT || path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root,'supabase-client.js'),'utf8');
const app = fs.readFileSync(path.join(root,'sprint2c-app.js'),'utf8');
const sql = fs.readFileSync(path.join(root,'supabase/sprint_02c/09_sprint_02c1_fa_h01_h02.sql'),'utf8');
function slice(src,start,next){const a=src.indexOf(start),b=src.indexOf(next,a+start.length);assert.ok(a>=0&&b>a,`Missing ${start}`);return src.slice(a,b);}
const uuid='11111111-1111-4111-8111-111111111111';
const booking='22222222-2222-4222-8222-222222222222';
function createClient(response,mode='supabase'){
  const calls=[];
  const ctx={backendMode:mode,getClient:()=>({rpc:async(...args)=>{calls.push(args);if(response instanceof Error)throw response;return response;}}),isNetworkError:e=>/network/i.test(e?.message||'')};
  vm.createContext(ctx);
  vm.runInContext(slice(client,'  async function extendBooking(','  async function getMyBookings(')+'\nthis.run=extendBooking;',ctx);
  return {calls,run:ctx.run};
}
function createApp(lang='es'){
  const host={state:{lang},escapeHtml:String,formatArs:n=>`ARS ${n}`};
  const ctx={host};vm.createContext(ctx);
  vm.runInContext(slice(app,'  function formatDemoAmount(','  function triggerDownload(')+'\nthis.note=demoCancellationNote;this.amount=formatDemoAmount;this.analytics=computeLocalOrServerAnalytics;',ctx);
  return ctx;
}
const cancelled={persistenceScope:'supabase_centralized',status:'cancelled',paymentMethod:'demo_simulated',isTestPayment:true,paymentStatus:'refunded'};
const event=(original,reversed,retained)=>({eventType:'cancelled',details:{demo_reversal:{original_amount:original,reversed_amount:reversed,retained_amount:retained,is_test:true,real_payment:false,externally_verified:false}}});
test('FA-C01 missing/timestamp/malformed quote never sends RPC',async()=>{const c=createClient({data:{ok:true}});for(const id of [undefined,null,'','2027-01-01T12:00:00Z','fake'])assert.equal((await c.run(booking,id)).code,'QUOTE_REQUIRED');assert.equal(c.calls.length,0);});
test('FA-C02 sends accepted UUID only, no timestamp or price',async()=>{const c=createClient({data:{ok:true,code:'OK'}});assert.equal((await c.run(booking,uuid)).ok,true);assert.equal(JSON.stringify(c.calls),JSON.stringify([['pf_extend_booking',{p_booking_id:booking,p_quote_id:uuid}]]));});
test('FA-C03 unavailable/ambiguous RPC schema fails closed without legacy fallback',async()=>{for(const code of ['PGRST202','PGRST203']){const c=createClient({error:{code,message:'schema'}});assert.equal((await c.run(booking,uuid)).code,'EXTENSION_CONTRACT_UNAVAILABLE');assert.equal(c.calls.length,1);}});
test('FA-C04 thrown contract error and network failure do not retry',async()=>{const e=Object.assign(new Error('missing'),{code:'PGRST202'});const c=createClient(e);assert.equal((await c.run(booking,uuid)).code,'EXTENSION_CONTRACT_UNAVAILABLE');assert.equal(c.calls.length,1);const n=createClient(new Error('network down'));assert.equal((await n.run(booking,uuid)).code,'NETWORK_ERROR');assert.equal(n.calls.length,1);});
test('FA-C05 server rejects stale quote without client changing the result',async()=>{const c=createClient({data:{ok:false,code:'QUOTE_STALE'}});assert.equal((await c.run(booking,uuid)).code,'QUOTE_STALE');assert.equal(c.calls.length,1);});
test('FA-C06 backend unavailable has no mutation or offline fallback',async()=>{const c=createClient({data:{ok:true}},'offline');assert.equal((await c.run(booking,uuid)).code,'BACKEND_UNAVAILABLE');assert.equal(c.calls.length,0);});
test('FA-C07 partial reversal display: reversed and retained exact, simulation only',()=>{const a=createApp();const n=a.note({...cancelled,events:[event(12000,9600,2400)]});assert.match(n,/ARS 9600/);assert.match(n,/ARS 2400/);assert.match(n,/Sin cobro real ni devolución externa/);});
test('FA-C08 full simulated reversal displays zero retained fee',()=>{const a=createApp('en');const n=a.note({...cancelled,events:[event(12000,12000,0)]});assert.match(n,/Simulated reversal: ARS 12000/);assert.match(n,/Simulated fee: ARS 0/);assert.match(n,/No real charge or external refund/);});
test('FA-C09 historical/malformed reversal is not asserted as verified',()=>{const a=createApp();for(const b of [{...cancelled,paymentStatus:'approved',events:[]},{...cancelled,events:[event(12000,12000,2400)]},{...cancelled,events:[]}]){const n=a.note(b);assert.match(n,/pendiente de conciliación/);assert.doesNotMatch(n,/Reversión simulada:/);}});
test('FA-C10 no demo reversal claim for real, external, active or offline booking',()=>{const a=createApp();for(const b of [{...cancelled,isTestPayment:false},{...cancelled,paymentMethod:'mercado_pago'},{...cancelled,status:'confirmed'},{...cancelled,persistenceScope:'local_demo'}])assert.equal(a.note({...b,events:[event(12000,9600,2400)]}),'');});
test('FA-C11 new analytics values preserved; old server figures unavailable',()=>{const a=createApp();const n=a.analytics([],{ok:true,summary:{simulatedPaidArs:100,simulatedReversedArs:9600,simulatedRetainedArs:2400,unreconciledDemoCancelledArs:12000,refundedArs:12000}});assert.equal(n.refundedArs,9600);assert.equal(n.simulatedPaidArs,100);assert.equal(n.simulatedRetainedArs,2400);assert.equal(n.unreconciledDemoCancelledArs,12000);const old=a.analytics([],{ok:true,summary:{simulatedPaidArs:12000,refundedArs:12000}});assert.equal(old.refundedArs,null);assert.equal(old.simulatedPaidArs,null);assert.equal(a.amount(old.refundedArs),'No disponible');assert.equal(a.amount(0),'ARS 0');});
test('FA-C12 SQL structural guard: legacy overload contains no data mutation or quote inference',()=>{const legacy=slice(sql,'CREATE OR REPLACE FUNCTION public.pf_extend_booking(','-- The existing (uuid,uuid)');assert.match(legacy,/SECURITY INVOKER/);assert.match(legacy,/CLIENT_UPDATE_REQUIRED/);assert.match(legacy,/FROM PUBLIC, anon/);assert.doesNotMatch(legacy,/\b(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\./i);assert.doesNotMatch(legacy,/pf_preview_booking_extension\(/);});
test('FA-C13 SQL structural guard: explicit split, ledger event, no backfill and no full-amount refund aggregate',()=>{assert.match(sql,/demo_reversed_amount \+ demo_retained_amount = amount/);assert.match(sql,/demo_reversed_amount=v_payment\.amount-v_fee,demo_retained_amount=v_fee/);assert.match(sql,/demo_simulated_reversal/);assert.match(sql,/payment\.demo_reversed/);assert.match(sql,/SUM\(p\.demo_reversed_amount\)/);assert.doesNotMatch(sql,/SUM\(p\.amount\)[^;]{0,220}p\.status='refunded'/);assert.match(sql,/PAYMENT_VERIFICATION_REQUIRED/);assert.match(sql,/ALREADY_CANCELLED/);});
