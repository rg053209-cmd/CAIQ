import {json} from '../http.js';
/** Google OpenID Connect: authorization code + PKCE, one-time state, nonce and opaque server-side sessions. */
const GOOGLE_AUTH='https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN='https://oauth2.googleapis.com/token';
const GOOGLE_JWKS='https://www.googleapis.com/oauth2/v3/certs';
const SESSION_COOKIE='caiq_session', FLOW_COOKIE='caiq_oauth_flow';
const OAUTH_TTL=600,SESSION_TTL=60*60*12;
const utf8=new TextEncoder();
function base64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'')}
function unbase64url(v){const s=v.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
function randomToken(){return base64url(crypto.getRandomValues(new Uint8Array(32)))}
async function digest(v){return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(v))))}
function parseCookies(request){const result={};for(const part of (request.headers.get('cookie')||'').split(';')){const [k,...v]=part.trim().split('=');if(k)result[k]=v.join('=')}return result}
function cookie(name,value,maxAge,secure){return name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+maxAge+(secure?'; Secure':'')}
function redirect(path,cookies=[]){const headers=new Headers({'location':path,'cache-control':'no-store','referrer-policy':'no-referrer'});for(const v of cookies)headers.append('set-cookie',v);return new Response(null,{status:303,headers})}
function config(env){const clientId=String(env.GOOGLE_CLIENT_ID||'').trim(),clientSecret=String(env.GOOGLE_CLIENT_SECRET||'').trim(),redirectUri=String(env.GOOGLE_REDIRECT_URI||'').trim();try{const url=new URL(redirectUri);if(url.username||url.password||url.search||url.hash||url.pathname!=='/api/auth/google/callback')return null;if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))return null;if(!clientId.endsWith('.apps.googleusercontent.com')||!clientSecret||!env.DB)return null;return{clientId,clientSecret,redirectUri,origin:url.origin,secure:url.protocol==='https:'}}catch{return null}}
async function currentUser(request,env){const cfg=config(env);if(!cfg)return null;const token=parseCookies(request)[SESSION_COOKIE];if(!token||!(/^[A-Za-z0-9_-]{43}$/.test(token)))return null;const hashed=await digest(token),now=Math.floor(Date.now()/1000);const session=await env.DB.prepare('SELECT subject, email, name, expires_at FROM auth_sessions WHERE token_hash=? AND expires_at>?').bind(hashed,now).first();if(!session)return null;return{subject:session.subject,email:session.email,name:session.name,owner:'google:'+session.subject}}
async function startGoogle(request,env){const cfg=config(env);if(!cfg)return redirect('/?auth=not_configured');const u=new URL(request.url);if(u.origin!==cfg.origin)return redirect('/?auth=wrong_origin');const state=randomToken(),verifier=randomToken(),nonce=randomToken(),flow=randomToken(),now=Math.floor(Date.now()/1000);const challenge=await digest(verifier);await env.DB.prepare('DELETE FROM oauth_flows WHERE expires_at<=?').bind(now).run();await env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(now).run();await env.DB.prepare('INSERT INTO oauth_flows(flow_hash,state_hash,verifier,nonce,expires_at) VALUES(?,?,?,?,?)').bind(await digest(flow),await digest(state),verifier,nonce,now+OAUTH_TTL).run();const url=new URL(GOOGLE_AUTH);url.search=new URLSearchParams({client_id:cfg.clientId,redirect_uri:cfg.redirectUri,response_type:'code',scope:'openid email profile',state,nonce,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'}).toString();return redirect(url.toString(),[cookie(FLOW_COOKIE,flow,OAUTH_TTL,cfg.secure)])}
let jwksCache=null;
async function verifyGoogleIdToken(token,cfg,expectedNonce,fetcher=fetch,now=Math.floor(Date.now()/1000)){
 if(typeof token!=='string'||token.length>20000)throw new Error('Invalid ID token');
 const parts=token.split('.');if(parts.length!==3)throw new Error('Invalid ID token');
 const header=JSON.parse(new TextDecoder().decode(unbase64url(parts[0]))),claims=JSON.parse(new TextDecoder().decode(unbase64url(parts[1])));
 if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>200)throw new Error('Invalid signing key');
 // Refresh once when Google's signing key rotates. Cache keys, never tokens.
 if(!jwksCache||jwksCache.expires<=now||!jwksCache.keys.some(k=>k.kid===header.kid)){
  const response=await fetcher(GOOGLE_JWKS,{headers:{accept:'application/json'}});if(!response.ok)throw new Error('Google key verification unavailable');
  const body=await response.json();if(!Array.isArray(body.keys))throw new Error('Invalid signing keys');
  const ttl=Number((response.headers.get('cache-control')||'').match(/max-age=(\d+)/)?.[1]||300);jwksCache={keys:body.keys,expires:now+Math.max(60,Math.min(ttl,3600))};
 }
 const jwk=jwksCache.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(k.use===undefined||k.use==='sig')&&(k.alg===undefined||k.alg==='RS256'));if(!jwk)throw new Error('Unknown signing key');
 const pub=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,unbase64url(parts[2]),utf8.encode(parts[0]+'.'+parts[1]));if(!valid)throw new Error('Invalid token signature');
 if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss))throw new Error('Invalid issuer');
 const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];if(!aud.includes(cfg.clientId)||(aud.length>1&&claims.azp!==cfg.clientId)||(claims.azp&&claims.azp!==cfg.clientId))throw new Error('Invalid audience');
 if(!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||claims.iat<now-OAUTH_TTL-60||claims.nonce!==expectedNonce)throw new Error('Expired or mismatched token');
 if(typeof claims.sub!=='string'||!/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.length>320||!claims.email.includes('@'))throw new Error('Verified Google email required');
 return{subject:claims.sub,email:claims.email,name:String(claims.name||claims.email).slice(0,160)};
}
async function callbackGoogle(request,env,fetcher=fetch){const cfg=config(env);if(!cfg)return redirect('/?auth=not_configured');const clear=cookie(FLOW_COOKIE,'',0,cfg.secure);const u=new URL(request.url);if(u.origin!==cfg.origin)return redirect('/?auth=wrong_origin',[clear]);const flow=parseCookies(request)[FLOW_COOKIE],state=u.searchParams.get('state'),code=u.searchParams.get('code');if(!flow||!state||!(/^[A-Za-z0-9_-]{43}$/.test(flow))||!(/^[A-Za-z0-9_-]{43}$/.test(state)))return redirect('/?auth=invalid_state',[clear]);
 const flowHash=await digest(flow),now=Math.floor(Date.now()/1000);
 const row=await env.DB.prepare('SELECT state_hash, verifier, nonce, expires_at FROM oauth_flows WHERE flow_hash=? AND expires_at>?').bind(flowHash,now).first();if(!row||row.state_hash!==await digest(state))return redirect('/?auth=invalid_state',[clear]);
 // Consume the state before exchanging the one-time code; reject replays.
 const consumed=await env.DB.prepare('DELETE FROM oauth_flows WHERE flow_hash=?').bind(flowHash).run();if(consumed.meta.changes!==1)return redirect('/?auth=invalid_state',[clear]);
 if(u.searchParams.has('error')||!code||code.length>4096)return redirect('/?auth=cancelled',[clear]);
 try{
  const response=await fetcher(GOOGLE_TOKEN,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body:new URLSearchParams({code,client_id:cfg.clientId,client_secret:cfg.clientSecret,redirect_uri:cfg.redirectUri,grant_type:'authorization_code',code_verifier:row.verifier})});
  if(!response.ok)throw new Error('Token exchange rejected');
  const token=await response.json();const user=await verifyGoogleIdToken(token.id_token,cfg,row.nonce,fetcher);
  // No Google access/refresh tokens are stored. A fresh opaque session binds the verified subject.
  const previous=parseCookies(request)[SESSION_COOKIE];if(previous)await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await digest(previous)).run();
  const session=randomToken();await env.DB.prepare('INSERT INTO auth_sessions(token_hash,subject,email,name,expires_at) VALUES(?,?,?,?,?)').bind(await digest(session),user.subject,user.email,user.name,now+SESSION_TTL).run();
  return redirect('/?welcome=1',[clear,cookie(SESSION_COOKIE,session,SESSION_TTL,cfg.secure)])
 }catch{return redirect('/?auth=google_failed',[clear])}
}
async function logoutGoogle(request,env){const cfg=config(env);const secure=cfg?.secure||new URL(request.url).protocol==='https:';if(request.method!=='POST'||request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid sign-out request'},403);const token=parseCookies(request)[SESSION_COOKIE];if(token&&cfg)await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await digest(token)).run();return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','cache-control':'no-store','set-cookie':cookie(SESSION_COOKIE,'',0,secure)}})}

export {currentUser,config,startGoogle,callbackGoogle,logoutGoogle,redirect};
