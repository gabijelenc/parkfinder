/* Offline-only policy validation: no SDK/client/network exists in this VM. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'../../..'),code=fs.readFileSync(path.join(root,'runtime-mode.js'),'utf8');
const api='https://qerrmfdpxbjwmeprwrbc.supabase.co',origin='https://parkfinder-mba.pages.dev';
const local={version:1,profile:'LOCAL_ONLY'},hosted={version:1,profile:'HOSTED',allowedOrigins:[origin],backendUrl:api};
const cfg={version:1,mode:'ONLINE_BETA',deployment:'HOSTED',backendUrl:api,publishableKey:'sb_publishable_public_fixture'};
const cases=[
 ['HOSTED-PINNED',hosted,cfg,origin,null],
 ['HOSTED-HTTP',hosted,cfg,'http://parkfinder-mba.pages.dev','HOSTED_HTTPS_REQUIRED'],
 ['HOSTED-FOREIGN-ORIGIN',hosted,cfg,'https://parkfinder-mba.pages.dev.evil.invalid','FRONTEND_ORIGIN_NOT_ALLOWED'],
 ['HOSTED-FOREIGN-BACKEND',hosted,{...cfg,backendUrl:'https://qerrmfdpxbjwmeprwrbc.supabase.co.evil.invalid'},origin,'BACKEND_ORIGIN_NOT_ALLOWED'],
 ['HOSTED-USERINFO',hosted,{...cfg,backendUrl:'https://name:example@qerrmfdpxbjwmeprwrbc.supabase.co'},origin,'INVALID_BACKEND_URL'],
 ['HOSTED-ACADEMIC',hosted,{...cfg,mode:'ACADEMIC_LOCAL'},origin,'ACADEMIC_MODE_NOT_ALLOWED'],
 ['HOSTED-WRONG-DEPLOYMENT',hosted,{...cfg,deployment:'LOCAL'},origin,'HOSTED_HTTPS_REQUIRED'],
 ['HOSTED-SECRET-ROLE',hosted,{...cfg,publishableKey:'e30.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.fake'},origin,'PUBLIC_ANON_KEY_REQUIRED'],
 ['HOSTED-SECRET-PREFIX',hosted,{...cfg,publishableKey:'sb_secret_forbidden_fixture'},origin,'PUBLIC_PUBLISHABLE_KEY_REQUIRED'],
 ['HOSTED-PLACEHOLDER',hosted,{...cfg,publishableKey:'sb_publishable_REPLACE_BEFORE_RELEASE'},origin,'PUBLIC_KEY_REQUIRED'],
 ['LOCAL-CLOUD-DENIAL',local,{...cfg,deployment:'LOCAL'},'http://localhost:3313','LOCAL_BACKEND_REQUIRED'],
 ['LOCAL-HOSTED-RELAXATION',local,cfg,'http://localhost:3313','LOCAL_BACKEND_REQUIRED'],
 ['LOCAL-VALID',local,{...cfg,deployment:'LOCAL',backendUrl:'http://127.0.0.1:3313/api'},'http://localhost:3313',null],
 ['ACADEMIC-VALID',local,{version:1,mode:'ACADEMIC_LOCAL'},'http://localhost:3323',null],
 ['MISSING-CONFIG',local,undefined,'http://localhost:3313','RUNTIME_CONFIGURATION_REQUIRED'],
 ['MISSING-POLICY',undefined,cfg,origin,'BUILD_POLICY_REQUIRED']
];
const out=[];
for(const [id,policy,c,where,expected] of cases){
 const u=new URL(where),w={ParkFinderRuntimeConfig:c,ParkFinderBuildPolicy:policy};
 const sandbox={window:w,location:u,URL,Object,JSON,Array,atob,document:{readyState:'loading',addEventListener:()=>{}},localStorage:{getItem:()=>'{"mode":"ACADEMIC_LOCAL","offline":true}'}};
 vm.runInNewContext(code,sandbox);assert.strictEqual(w.ParkFinderRuntime.error,expected,id);assert.strictEqual(w.ParkFinderRuntime.valid,!expected,id);assert(Object.isFrozen(w.ParkFinderRuntime));if(policy && policy.allowedOrigins)assert(Object.isFrozen(policy.allowedOrigins));
 out.push({id:'REL-POLICY-'+id,result:'PASS',expected:expected||'valid exact profile',observed:{error:w.ParkFinderRuntime.error,valid:w.ParkFinderRuntime.valid,network_or_SDK_present:false}});
}
fs.writeFileSync(path.join(root,'release/controlled/evidence/runtime-policy.json'),JSON.stringify(out,null,2));console.log('Offline runtime/origin/mode/key tests PASS',out.length);
