import {createServer} from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import {createMemoryDB} from '../database/memory.mjs';
import {createApp} from './routes.js';
import {config} from './auth/google.js';
import {loadAssets} from './assets.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const envPath=resolve(root,'.env');
// The .env file is local-only. Never expose it or commit credentials.
if(existsSync(envPath))for(const line of readFileSync(envPath,'utf8').split(/\r?\n/)){
 const m=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);if(!m||process.env[m[1]]!==undefined)continue;
 const v=m[2];process.env[m[1]]=(v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))?v.slice(1,-1):v;
}
const worker=createApp(loadAssets());
const memoryMode=process.argv.includes('--memory')||process.env.CAIQ_DATABASE==='memory';
let DB;
if(memoryMode)DB=createMemoryDB();
else{
 try{
  const {openDatabase}=await import('../database/sqlite.mjs');
  DB=openDatabase();
 }catch(error){
  if(error.code==='ERR_UNKNOWN_BUILTIN_MODULE'||error.code==='ERR_MODULE_NOT_FOUND'){
   console.error('SQLite requires Node.js 22.13 or newer. Update Node.js or run npm run dev:memory for a temporary demo.');
  }else console.error('Could not open the local SQLite database. Check permissions and database files.');
  process.exit(1);
 }
}
const arg=key=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:undefined;
const port=Number(arg('--port')||process.env.PORT||5173),host=arg('--host')||process.env.HOST||'127.0.0.1';
const env={DB,GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI};
const server=createServer(async(req,res)=>{try{
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>220000){res.writeHead(413);res.end('Request too large');return}chunks.push(chunk)}
 const headers=new Headers(req.headers);
 // Incoming proxy identity headers are deliberately not accepted as authentication.
 headers.delete('oai-authenticated-user-id');
 const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
 const r=await worker.fetch(request,env),out=Object.fromEntries(r.headers);delete out['set-cookie'];res.writeHead(r.status,{...out,...(r.headers.getSetCookie().length?{'set-cookie':r.headers.getSetCookie()}:{})});res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Local server unavailable')}});
server.listen(port,host,()=>{
 console.log('CAIQ: http://localhost:'+port);
 if(!config(env))console.log('Google sign-in is locked until .env credentials are configured. See README.md.');
 else console.log('Google sign-in configuration loaded. Sign-in requires matching registered redirect URI.');
 console.log(memoryMode?'Temporary in-memory database; data resets on restart.':'SQLite database: database/caiq.sqlite (persistent).');
 console.log('Use only fictional sample data.');
});

for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{DB.close?.();process.exit(0)}));
