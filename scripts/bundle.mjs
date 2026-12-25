import {readFileSync,writeFileSync} from 'node:fs';
// Build the same modular source into a portable Cloudflare Worker.
const read=p=>readFileSync(p,'utf8');
const modules=['shared/finance-engine.js','backend/http.js','backend/auth/google.js','backend/routes.js'];
const strip=source=>source.replace(/^import[^\n]*;\s*$/gm,'').replace(/^export \{[^}]+\};\s*$/gm,'').replace(/^export function /gm,'function ');
const assets={HTML:'frontend/index.html',CSS:'frontend/style.css',CLIENT:'frontend/app.js',ENGINE:'shared/finance-engine.js'};
let moduleCode=modules.map(p=>strip(read(p))).join('\n');
for(const [k,p] of Object.entries(assets))moduleCode+='\nconst '+k+'='+JSON.stringify(read(p))+';\n';
moduleCode+='\nexport default createApp({HTML,CSS,CLIENT,ENGINE});\n';
writeFileSync('dist/server/index.js',moduleCode);
