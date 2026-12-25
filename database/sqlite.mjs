import {DatabaseSync} from 'node:sqlite';
import {existsSync,openSync,closeSync,chmodSync,readFileSync,readdirSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const defaultPath=fileURLToPath(new URL('./caiq.sqlite',import.meta.url));
const migrations=fileURLToPath(new URL('./migrations/',import.meta.url));

/** Local persistent SQLite implementation of the D1 prepare/bind/first/run API. */
export function openDatabase(path=defaultPath){
  if(path!==':memory:'){
    mkdirSync(dirname(path),{recursive:true});
    if(!existsSync(path)){
      try{closeSync(openSync(path,'wx',0o600))}catch(error){if(error.code!=='EEXIST')throw error}
    }
    chmodSync(path,0o600);
  }
  const db=new DatabaseSync(path);
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN;');
    for(const file of readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort()){
      db.exec(readFileSync(join(migrations,file),'utf8'));
    }
    db.exec('COMMIT;');
  }catch(error){
    try{db.exec('ROLLBACK;')}catch{}
    db.close();throw error;
  }
  return {
    prepare(sql){
      const stmt=db.prepare(sql);
      let params=[];
      return {
        bind(...args){params=args;return this},
        async first(){return stmt.get(...params)??null},
        async run(){const result=stmt.run(...params);return {meta:{changes:Number(result.changes)}}}
      };
    },
    close(){db.close()}
  };
}
