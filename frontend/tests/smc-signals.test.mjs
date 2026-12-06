import assert from 'node:assert/strict';
import {signalFromEvents,calculateSMCSignals,completeBias} from '../src/smc-signals-core.js';
const bar=(i,o,h,l,c)=>({time:1700000040+i*60,open:o,high:h,low:l,close:c});
const bars=[bar(0,100,102,90,100),bar(1,100,105,99,104),bar(2,104,111,103,110),bar(3,106,109,103,108),bar(4,108,127,106,125),bar(5,125,165,120,160)];
const events={confirmed:bars.map(()=>1),bullSweep:[95,null,null,null,null,null],internalBreak:[null,2,null,null,null,null],swingBreak:[null,null,1,null,null,null],bullObTop:[null,null,105,null,null,null],bullObBottom:[null,null,102,null,null,null]};
const ctx={interval:'1m',lastConfirmed:true}, settings={bufferPct:0};
const v=signalFromEvents(bars,events,settings,ctx);
assert.equal(v.buy[3],1);assert.equal(v.entry[3],108);assert.equal(v.stop[3],90);assert.equal(v.tp1[3],126);assert.equal(v.tp2[3],144);assert.equal(v.tp3[3],162);assert.equal(v.hit1[3],null);assert.equal(v.hit1[4],1);assert.equal(v.hit2[5],1);assert.equal(v.hit3[5],1);
const both=[...bars.slice(0,4),bar(4,108,165,89,110)];
const amb=signalFromEvents(both,events,settings,ctx);assert.equal(amb.stopped[4],1);assert.equal(amb.hit1[4],null);
const be=signalFromEvents([...bars.slice(0,5),bar(5,125,145,107,120)],events,{...settings,breakEven:true},ctx);assert.equal(be.stop[5],108);assert.equal(be.stopped[5],1);assert.equal(be.hit2[5],null);
const sellBars=bars.map(b=>({...b,open:300-b.open,close:300-b.close,high:300-b.low,low:300-b.high}));
const sellEvents={confirmed:events.confirmed,bearSweep:[205,null,null,null,null,null],internalBreak:[null,-2,null,null,null,null],swingBreak:[null,null,-1,null,null,null],bearObTop:[null,null,198,null,null,null],bearObBottom:[null,null,195,null,null,null]};
const short=signalFromEvents(sellBars,sellEvents,settings,ctx);assert.equal(short.sell[3],1);assert.equal(short.stop[3],210);assert.equal(short.tp3[3],138);assert.equal(short.hit3[5],-1);
const gap=signalFromEvents([...bars.slice(0,4),{...bars[4],time:bars[4].time+60}],events,settings,ctx);assert.equal(gap.unknown[4],1);assert.equal(gap.hit1[4],null);
assert.equal(signalFromEvents(bars,events,{...settings,targetMode:'liquidity'},ctx).buy[3],null);
assert.equal(signalFromEvents(bars,events,{...settings,htf:true},ctx).buy[3],null);
assert.equal(signalFromEvents(bars,events,{...settings,mode:'combined'},ctx).buy[3],null);
assert.equal(signalFromEvents(bars,{...events,confirmed:[1,1,1,0,0,0]},settings,ctx).buy[3],null);
for(let n=1;n<=bars.length;n++){const prefix=signalFromEvents(bars.slice(0,n),Object.fromEntries(Object.entries(events).map(([k,a])=>[k,a.slice(0,n)])),settings,ctx);for(const k of Object.keys(v))assert.deepEqual(prefix[k],v[k].slice(0,n),k+' prefix '+n);}
const wave=Array.from({length:200},(_,i)=>{const p=100+Math.sin(i*.3)*10;return bar(i,p,p+1,p-1,p+.1)});
const all=calculateSMCSignals(wave,{htf:true},ctx);for(const n of [15,61,120,199]){const p=calculateSMCSignals(wave.slice(0,n),{htf:true},ctx);for(const k of Object.keys(all))assert.deepEqual(p[k],all[k].slice(0,n));}
assert(completeBias(wave,wave.map(()=>1),60,15,false,3).slice(0,14).every(x=>x===null));
console.log('SMC signal confirmation, mirrored entries, targets, stop precedence, gaps and prefix tests passed');
