/** Development/test-only D1-compatible store; all data resets when the process restarts. */
export function createMemoryDB(){
 const workspaces=new Map(),flows=new Map(),sessions=new Map();
 const result=changes=>({meta:{changes}});
 return {prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){
  if(sql.startsWith('SELECT state_json'))return workspaces.get(args[0])||null;
  if(sql.startsWith('SELECT state_hash')){const r=flows.get(args[0]);return r&&r.expires_at>args[1]?{...r}:null}
  if(sql.startsWith('SELECT subject')){const r=sessions.get(args[0]);return r&&r.expires_at>args[1]?{...r}:null}
  throw new Error('Unsupported read: '+sql)
 },async run(){
  if(sql.startsWith('INSERT OR IGNORE INTO workspaces')){if(workspaces.has(args[0]))return result(0);workspaces.set(args[0],{state_json:args[1],version:1});return result(1)}
  if(sql.startsWith('UPDATE workspaces')){const [state,_,owner,version]=args;const old=workspaces.get(owner);if(!old||old.version!==version)return result(0);workspaces.set(owner,{state_json:state,version:version+1});return result(1)}
  if(sql.startsWith('INSERT INTO oauth_flows')){const [key,state_hash,verifier,nonce,expires_at]=args;if(flows.has(key))throw Error('Duplicate flow');flows.set(key,{state_hash,verifier,nonce,expires_at});return result(1)}
  if(sql.startsWith('INSERT INTO auth_sessions')){const [key,subject,email,name,expires_at]=args;if(sessions.has(key))throw Error('Duplicate session');sessions.set(key,{subject,email,name,expires_at});return result(1)}
  if(sql.startsWith('DELETE FROM oauth_flows WHERE flow_hash='))return result(flows.delete(args[0])?1:0);
  if(sql.startsWith('DELETE FROM auth_sessions WHERE token_hash='))return result(sessions.delete(args[0])?1:0);
  if(sql.startsWith('DELETE FROM oauth_flows WHERE expires_at')||sql.startsWith('DELETE FROM auth_sessions WHERE expires_at')){const map=sql.includes('oauth_flows')?flows:sessions;let n=0;for(const [k,v] of map)if(v.expires_at<=args[0]){map.delete(k);n++}return result(n)}
  throw new Error('Unsupported write: '+sql);
 }}}}
}
