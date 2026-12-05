import assert from 'node:assert/strict';
import {calculateSMC,smcDrawings} from '../src/smc-core.js';
const bar=(i,o,h,l,c)=>({time:1700000040+i*60,open:o,high:h,low:l,close:c});
const bars=[bar(0,10,11,9,10),bar(1,11,15,10,14),bar(2,14,16,13,15),bar(3,15,16,10,11)];
const ctx={interval:'1m',lastConfirmed:true};
const v=calculateSMC(bars,{},ctx);
assert.equal(v.bullFvgTop[1],null);assert.equal(v.bullFvgTop[2],13);assert.equal(v.bullFvgBottom[2],11);
assert.equal(calculateSMC(bars.slice(0,3),{},{...ctx,lastConfirmed:false}).bullFvgTop[2],null);
assert.equal(smcDrawings(bars,v,{mitigated:true}).find(d=>d.kind==='box').to.time,bars[3].time);
assert.equal(smcDrawings(bars,v,{mitigated:false}).filter(d=>d.kind==='box').length,0);
const wave=Array.from({length:160},(_,i)=>{const p=100+10*Math.sin(i*.4)+i*.025;return bar(i,p,p+1,p-1,p+.2)});
const settings={swingLength:3,internalLength:2};
const all=calculateSMC(wave,settings,ctx);
assert(all.swingHigh.some(x=>x!==null));
for(let n=1;n<=wave.length;n++){const prefix=calculateSMC(wave.slice(0,n),settings,ctx);for(const k of Object.keys(all))assert.deepEqual(prefix[k],all[k].slice(0,n),k+' prefix '+n);}
const bad=[...bars.slice(0,2),{...bars[2],time:bars[2].time+60}];
assert.equal(calculateSMC(bad,{},ctx).bullFvgTop[2],null);
const large=Array.from({length:15016},(_,i)=>{const p=100+Math.sin(i*.4)*10;return bar(i,p,p+1,p-1,p+.2)});
const result=calculateSMC(large,settings,ctx);
assert.equal(result.confirmed.length,15016);assert(smcDrawings(large,result,settings).length<=300);
console.log('SMC confirmed-prefix, zone lifecycle, gap and 15,016-bar regressions passed');

await import('./smc-signals.test.mjs');
