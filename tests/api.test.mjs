import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createMemoryDB} from '../database/memory.mjs';
import {createApp} from '../backend/routes.js';
import {loadAssets} from '../backend/assets.mjs';
let worker=createApp(loadAssets());
if(process.env.CAIQ_TEST_BUILD==='hosted'){
  execFileSync('bash',['scripts/build.sh']);
  worker=(await import('../dist/server/index.js')).default;
}
const landing=await worker.fetch(new Request('http://localhost:5173/'),{});
assert.equal(landing.status,200);assert.match(await landing.text(),/CAIQ/);
for(const asset of ['/style.css','/app.js','/engine.js']){
 const response=await worker.fetch(new Request('http://localhost:5173'+asset),{});
 assert.equal(response.status,200);assert.ok((await response.text()).length>100);
}

const DB=process.env.CAIQ_TEST_DB==='sqlite'?(await import('../database/sqlite.mjs')).openDatabase(':memory:'):createMemoryDB(),origin='http://localhost:5173',clientId='test-client.apps.googleusercontent.com';
const env={DB,GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:'test-only-secret',GOOGLE_REDIRECT_URI:origin+'/api/auth/google/callback'};
const invoke=(path,{cookie='',method='GET',body,headers={},configuration=env}={})=>worker.fetch(new Request(origin+path,{method,headers:{cookie,...headers,...(method==='POST'?{'origin':origin,'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),configuration);
const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',publicKey),kid:'test-key-2027',alg:'RS256',use:'sig'};
const b64=x=>Buffer.from(x).toString('base64url');
let mockClaims,tokenExchanges=0;
async function jwt(claims){const msg=b64(JSON.stringify({alg:'RS256',kid:jwk.kid}))+'.'+b64(JSON.stringify(claims));return msg+'.'+b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(msg))))}
const actualFetch=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return new Response(JSON.stringify({keys:[jwk]}),{headers:{'cache-control':'max-age=600'}});
 if(url==='https://oauth2.googleapis.com/token'){tokenExchanges++;assert.equal(opts.body.get('client_id'),clientId);assert.equal(opts.body.get('redirect_uri'),env.GOOGLE_REDIRECT_URI);assert.ok(opts.body.get('code_verifier').length>=43);return new Response(JSON.stringify({id_token:await jwt(mockClaims)}))}
 throw Error('Unexpected network request in test');
};
const cookieValue=(r,name)=>r.headers.getSetCookie().find(v=>v.startsWith(name+'='))?.split(';')[0];
async function begin(){const r=await invoke('/api/auth/google/start');assert.equal(r.status,303);const url=new URL(r.headers.get('location'));assert.equal(url.hostname,'accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('scope'),'openid email profile');const flow=cookieValue(r,'caiq_oauth_flow');assert.ok(flow);assert.ok(r.headers.getSetCookie()[0].includes('HttpOnly'));return {flow,state:url.searchParams.get('state'),nonce:url.searchParams.get('nonce')}}
async function finish(f,subject,extra={}){const now=Math.floor(Date.now()/1000);mockClaims={iss:'https://accounts.google.com',aud:clientId,sub:subject,email:subject+'@gmail.com',email_verified:true,name:'Test '+subject,nonce:f.nonce,iat:now,exp:now+600,...extra};return invoke('/api/auth/google/callback?state='+f.state+'&code=testCode',{cookie:f.flow})}
async function login(subject){const f=await begin(),r=await finish(f,subject);assert.equal(r.headers.get('location'),'/?welcome=1');const session=cookieValue(r,'caiq_session');assert.ok(session);return session}
assert.equal((await invoke('/api/state')).status,401);
assert.equal((await invoke('/api/state',{headers:{'oai-authenticated-user-id':'spoofed'}})).status,401);
assert.equal((await(await invoke('/api/auth/me',{configuration:{DB}})).json()).configured,false);
const flow=await begin();const before=tokenExchanges;assert.equal((await invoke('/api/auth/google/callback?state='+flow.state+'&code=x')).headers.get('location'),'/?auth=invalid_state');assert.equal(tokenExchanges,before);
const failed=await finish(flow,'V',{email_verified:false});assert.equal(failed.headers.get('location'),'/?auth=google_failed');assert.equal((await finish(flow,'V')).headers.get('location'),'/?auth=invalid_state');
const wrongNonce=await begin();assert.equal((await finish(wrongNonce,'N',{nonce:'wrong'})).headers.get('location'),'/?auth=google_failed');
const wrongAudience=await begin();assert.equal((await finish(wrongAudience,'Z',{aud:'different-client'})).headers.get('location'),'/?auth=google_failed');
const a=await login('A'),b=await login('B');assert.equal((await(await invoke('/api/auth/me',{cookie:a})).json()).user.email,'A@gmail.com');
const aData=await(await invoke('/api/state',{cookie:a})).json(),bData=await(await invoke('/api/state',{cookie:b})).json();assert.notEqual(aData.state.docs[0].id,bData.state.docs[0].id);
const invalid=await invoke('/api/state',{cookie:b,method:'POST',body:{action:'approve',payload:aData.state.docs[0],version:bData.version}});assert.equal(invalid.status,400);
const result=await invoke('/api/state',{cookie:a,method:'POST',body:{action:'upload',payload:{name:'a.json',text:'{"date":"2026-11-10","party":"Test","type":"Expense","category":"Other","subtotal":100,"tax":18,"total":118}'},version:aData.version}});assert.equal(result.status,200);const a2=await result.json();assert.equal(a2.state.docs.length,aData.state.docs.length+1);assert.equal((await(await invoke('/api/state',{cookie:b})).json()).state.docs.length,bData.state.docs.length);
assert.equal((await invoke('/api/state',{cookie:a,method:'POST',body:{action:'clear',version:aData.version}})).status,409);
const cross=await worker.fetch(new Request(origin+'/api/state',{method:'POST',headers:{cookie:a,origin:'https://wrong.test','content-type':'application/json'},body:JSON.stringify({action:'clear',version:a2.version})}),env);assert.equal(cross.status,403);
assert.equal((await invoke('/api/auth/logout',{cookie:a,method:'POST',body:{}})).status,200);assert.equal((await invoke('/api/state',{cookie:a})).status,401);assert.equal((await invoke('/api/state',{cookie:b})).status,200);
globalThis.fetch=actualFetch;
DB.close?.();
console.log('Google OAuth mocked end-to-end tests passed: PKCE, state/replay, verified email, nonce/audience, sessions, identity isolation, CSRF, logout.');
