import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDatabase} from '../database/sqlite.mjs';

const directory=mkdtempSync(join(tmpdir(),'caiq-sqlite-test-'));
const path=join(directory,'test.sqlite');
let db;
try{
  db=openDatabase(path);
  const state={business:'fictional test'};
  await db.prepare('INSERT INTO workspaces(owner_id,state_json,version,updated_at) VALUES(?,?,1,?)').bind('google:test-account',JSON.stringify(state),new Date().toISOString()).run();
  await db.prepare('INSERT INTO auth_sessions(token_hash,subject,email,name,expires_at) VALUES(?,?,?,?,?)').bind('hashed-test-session','test-account','test@example.invalid','Test',Math.floor(Date.now()/1000)+60).run();
  db.close();db=null;
  db=openDatabase(path);
  const row=await db.prepare('SELECT state_json, version FROM workspaces WHERE owner_id=?').bind('google:test-account').first();
  assert.deepEqual(JSON.parse(row.state_json),state);
  assert.equal(row.version,1);
  assert.equal(await db.prepare('SELECT state_json FROM workspaces WHERE owner_id=?').bind('google:other').first(),null);
  assert.equal((await db.prepare('SELECT subject FROM auth_sessions WHERE token_hash=?').bind('hashed-test-session').first()).subject,'test-account');
  await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind('hashed-test-session').run();
  db.close();db=null;
  db=openDatabase(path);
  assert.equal(await db.prepare('SELECT subject FROM auth_sessions WHERE token_hash=?').bind('hashed-test-session').first(),null);
  if(process.platform!=='win32')assert.equal(statSync(path).mode&0o777,0o600);
  console.log('Persistent SQLite test passed: data survives reopening, account isolation, logout persists, restrictive file permissions.');
}finally{
  db?.close();
  rmSync(directory,{recursive:true,force:true});
}
