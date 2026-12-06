// Build metadata is local evidence, never deployed.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const meta=JSON.parse(readFileSync(resolve(root,'dist/build-meta.json'),'utf8'));
const outputs=meta.outputs;
const entries=['dist/terminal.js','dist/account-chart.js'];
const chunkName=/^dist\/chart-chunks\/chunk-[A-Z0-9]+\.js$/;
const chunks=Object.keys(outputs).filter(p=>chunkName.test(p));
assert(chunks.length>0,'expected a shared chunk');
function closure(entry,seen=new Set()){
  assert(outputs[entry], 'missing build output '+entry);
  if(seen.has(entry))return seen;
  seen.add(entry);
  for(const dep of outputs[entry].imports){
    assert(!dep.external,'unexpected external runtime dependency '+dep.path);
    assert(chunkName.test(dep.path),'non-hashed module import '+dep.path);
    closure(dep.path,seen);
  }
  return seen;
}
const sets=entries.map(p=>closure(p));
const common=chunks.filter(p=>sets.every(s=>s.has(p)));
assert(common.length>0,'two entrypoints must share actual emitted code');
const oac=p=>Object.entries(outputs[p].inputs).filter(([name])=>name.includes('node_modules/openalgo-charts/'));
assert(common.some(p=>oac(p).some(([,v])=>v.bytesInOutput>0)),'OpenAlgo library must be present in shared chunk');
const expected=new Set([...sets[0],...sets[1]]);
assert.deepEqual(readdirSync(resolve(root,'dist/chart-chunks')).sort(),chunks.map(p=>p.split('/').at(-1)).sort(),'stale or missing chunks');
const jsBytes=[...expected].reduce((n,p)=>n+statSync(resolve(root,p)).size,0);
for(const p of expected)console.log(p+': '+outputs[p].bytes.toLocaleString('en-US')+' bytes');
console.log('Combined deployable JS: '+jsBytes.toLocaleString('en-US')+' bytes; shared: '+common.map(p=>outputs[p].bytes).reduce((a,b)=>a+b,0).toLocaleString('en-US')+' bytes');
assert(jsBytes<=2_800_000,'shared frontend raw JS exceeds 2.8 MB regression ceiling');
console.log('PASS: both entrypoints share OpenAlgo code, hashed same-origin module graph, no external imports');
