import {readFileSync} from 'node:fs';

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

export function loadAssets(){
  return {
    HTML:source('../frontend/index.html'),
    CSS:source('../frontend/style.css'),
    CLIENT:source('../frontend/app.js'),
    ENGINE:source('../shared/finance-engine.js')
  };
}
