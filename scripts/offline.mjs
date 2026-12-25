import {readFileSync,writeFileSync} from 'node:fs';
let html=readFileSync('frontend/index.html','utf8');
const css=readFileSync('frontend/style.css','utf8');
const engine=readFileSync('shared/finance-engine.js','utf8').replace(/export \{[^}]+\};\s*$/,'');
const client=readFileSync('frontend/app.js','utf8').replace(/^import .*?\n/,'');
html=html.replace('<link rel="stylesheet" href="/style.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="/app.js"></script>',()=>'<script type="module">'+(engine+'\n'+client).replace(/<\/script/gi,'<\\/script')+'</script>');
writeFileSync(process.argv[2]||'CAIQ_Demo.html',html);
