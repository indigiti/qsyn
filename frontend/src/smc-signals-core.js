/** Causal research-only signal state machine. No orders, no fill or profitability claims. */
import {calculateSMC} from './smc-core.js';
import {calculateWickScience} from './wick-science-core.js';
export const SMC_SIGNALS_ID='qsyn-smc-signals';
function intervalSeconds(interval){
  const m=/^(\d+)(s|m|h)$/.exec(String(interval??''));
  return m?Number(m[1])*({s:1,m:60,h:3600}[m[2]]):0;
}
export function completeBias(bars,confirmed,seconds,minutes,india,swingLength){
  const result=Array(bars.length).fill(null), higher=[], available=[];
  const width=minutes*60;
  if(!seconds||width<=seconds||width%seconds!==0)return result;
  let group=null;
  for(let i=0;i<bars.length;i++){
    if(confirmed[i]!==1){group=null;continue;}
    const b=bars[i], day=Math.floor((b.time+19800)/86400)*86400-19800, open=day+33300;
    if(india&&(b.time<open||b.time+seconds>day+55800)){group=null;continue;}
    const origin=india?open:0, bucket=origin+Math.floor((b.time-origin)/width)*width;
    if(!group||group.time!==bucket){
      group={time:bucket,open:b.open,high:b.high,low:b.low,close:b.close,count:0,valid:b.time===bucket,last:b.time-seconds};
    }
    if(group.last+seconds!==b.time)group.valid=false;
    group.high=Math.max(group.high,b.high);group.low=Math.min(group.low,b.low);group.close=b.close;group.count++;group.last=b.time;
    if(b.time+seconds===bucket+width){
      if(group.valid&&group.count===width/seconds){higher.push({time:bucket,open:group.open,high:group.high,low:group.low,close:group.close});available.push(i);}
      group=null;
    }
  }
  const v=calculateSMC(higher,{swingLength,internalLength:swingLength,breakType:'close'},{interval:minutes+'m',lastConfirmed:true});
  let cursor=0,bias=null,prior=null;
  for(let i=0;i<bars.length;i++){
    if(cursor<available.length&&available[cursor]===i){
      if(prior!==null&&higher[cursor].time-prior!==width)bias=null;
      const event=v.swingBreak[cursor];if(event!==null)bias=Math.sign(event);
      prior=higher[cursor].time;cursor++;
    }
    if(confirmed[i]===1)result[i]=bias;
  }
  return result;
}
export function signalFromEvents(bars,v,s={},ctx={},filters={}){
  const n=bars.length, out={};
  for(const k of ['buy','sell','entry','stop','initialStop','tp1','tp2','tp3','hit1','hit2','hit3','stopped','unknown','tradeId','direction','stage','risk','rr'])out[k]=Array(n).fill(null);
  const num=(x,d,min,max)=>Number.isFinite(Number(x))&&Number(x)>=min&&Number(x)<=max?Number(x):d;
  const expiry=Math.floor(num(s.expiry,80,3,500)), buffer=num(s.bufferPct,.02,0,5)/100;
  const minRR=num(s.minRR,2,1,10), r1=num(s.rr1,1,.1,20),r2=num(s.rr2,2,.1,20),r3=num(s.rr3,3,.1,20);
  const seconds=intervalSeconds(ctx.interval);
  if(!seconds||!(r1<r2&&r2<r3)||r3<minRR&&s.targetMode!=='liquidity')return out;
  let setup=null,trade=null, serial=0, lastValid=-1, levels=[];
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  function write(i,t){
    out.tradeId[i]=t.id;out.direction[i]=t.dir;out.entry[i]=t.entry;out.stop[i]=t.stop;out.initialStop[i]=t.initial;
    out.tp1[i]=t.targets[0];out.tp2[i]=t.targets[1];out.tp3[i]=t.targets[2];out.risk[i]=Math.abs(t.entry-t.initial);
    out.rr[i]=Math.abs(t.targets[2]-t.entry)/out.risk[i];
  }
  for(let i=0;i<n;i++){
    if(v.confirmed[i]!==1){
      if(i===n-1)break;
      if(trade){out.unknown[i]=trade.dir;trade=null;}
      setup=null;levels=[];lastValid=-1;continue;
    }
    const b=bars[i], gap=lastValid>=0&&b.time-bars[lastValid].time!==seconds;
    lastValid=i;
    if(gap){if(trade){write(i,trade);out.unknown[i]=trade.dir;trade=null;}setup=null;levels=[];continue;}
    // Remove levels already traded through; only confirmed, unswept levels
    // present at the signal close are eligible target references.
    levels=levels.filter(l=>l.dir===1?b.high<l.price:b.low>l.price);
    for(const [k,dir] of [['swingHigh',1],['swingLow',-1],['swingEqualHigh',1],['swingEqualLow',-1]]){
      const price=v[k]?.[i];
      if(finite(price)&&(dir===1?b.high<price:b.low>price))levels.push({price,dir});
    }
    if(levels.length>120)levels=levels.slice(-120);
    if(trade){
      const t=trade;write(i,t);
      // Stop wins over every new target if both touch in this OHLC bar.
      // This is a conservative classification, not an execution/fill price.
      const stopped=t.dir===1?b.low<=t.stop:b.high>=t.stop;
      if(stopped){out.stopped[i]=t.dir;trade=null;continue;}
      for(let j=t.hit;j<3;j++){
        if(!(t.dir===1?b.high>=t.targets[j]:b.low<=t.targets[j]))break;
        out['hit'+(j+1)][i]=t.dir;t.hit=j+1;
      }
      if(t.hit===3){trade=null;continue;}
      if(s.breakEven===true&&t.hit>=1)t.stop=t.dir===1?Math.max(t.stop,t.entry):Math.min(t.stop,t.entry);
      continue;
    }
    const bull=finite(v.bullSweep?.[i]),bear=finite(v.bearSweep?.[i]);
    if(bull&&bear){setup=null;continue;}
    if(bull||bear){setup={dir:bull?1:-1,extreme:bull?b.low:b.high,start:i,stage:1,at:i,zones:[]};out.stage[i]=setup.dir;continue;}
    if(!setup)continue;
    const a=setup,dir=a.dir;
    if(i-a.start>expiry||(dir===1?b.low<a.extreme:b.high>a.extreme)){setup=null;continue;}
    const internal=v.internalBreak?.[i], swing=v.swingBreak?.[i];
    if((finite(internal)&&Math.sign(internal)===-dir)||(finite(swing)&&Math.sign(swing)===-dir)){setup=null;continue;}
    if(a.stage===1){
      if(internal===dir*2||swing===dir*2){a.stage=2;a.at=i;out.stage[i]=dir*2;}
      continue;
    }
    if(a.stage===2){
      if(swing!==dir||i<=a.at)continue;
      a.stage=3;a.at=i;out.stage[i]=dir*3;
    }
    const prefix=dir===1?'bull':'bear';
    // Retest only previously formed zones; no same-bar creation+entry.
    const candidates=a.zones.filter(z=>i>z.at&&i-z.at<=expiry);
    let rejection=false;
    a.zones=candidates.filter(z=>{
      const touched=b.low<=z.top&&b.high>=z.bottom;
      if(touched){
        if(dir===1?b.close>b.open&&b.close>z.top&&b.low>=z.bottom:b.close<b.open&&b.close<z.bottom&&b.high<=z.top)rejection=true;
        return false; // first touch consumes the zone
      }
      return !(dir===1?b.low<z.bottom:b.high>z.top);
    });
    for(const kind of ['Ob','Fvg']){
      const top=v[prefix+kind+'Top']?.[i],bottom=v[prefix+kind+'Bottom']?.[i];
      if(finite(top)&&finite(bottom)&&top>bottom)a.zones.push({top,bottom,at:i});
    }
    if(a.zones.length>16)a.zones.shift();
    if(!rejection)continue;
    if(s.htf===true&&(filters.bias15?.[i]!==dir||filters.bias60?.[i]!==dir))continue;
    if(s.mode==='combined'){
      const m=dir===1?filters.mfe?.longEntry:filters.mfe?.shortEntry;
      const opp=dir===1?filters.mfe?.shortEntry:filters.mfe?.longEntry;
      const window=Math.floor(num(s.mfeWindow,5,1,30));
      let match=false;
      for(let j=i;j>=Math.max(a.start,i-window+1);j--){
        if(opp?.[j]===1)break;
        if(m?.[j]===1){match=true;break;}
      }
      if(!match)continue;
    }
    const entry=b.close;
    if(!finite(entry)||entry<=0)continue;
    const tick=finite(ctx.tickSize)&&ctx.tickSize>0?ctx.tickSize:null;
    const raw=a.extreme-dir*Math.max(Math.abs(a.extreme)*buffer,tick??0);
    const stop=tick?(dir===1?Math.floor(raw/tick):Math.ceil(raw/tick))*tick:raw;
    const risk=dir*(entry-stop);
    if(!(risk>0&&stop>0))continue;
    let targets;
    if(s.targetMode==='liquidity'){
      const prices=[...new Set(levels.filter(l=>l.dir===dir&&dir*(l.price-entry)>0).map(l=>l.price))].sort((a,b)=>dir*(a-b));
      targets=prices.slice(0,3);
      if(targets.length<3||dir*(targets[2]-entry)/risk<minRR)continue;
    }else{
      targets=[r1,r2,r3].map(r=>entry+dir*risk*r);
      if(tick)targets=targets.map(p=>(dir===1?Math.ceil(p/tick):Math.floor(p/tick))*tick);
    }
    if(targets.some((p,j)=>!finite(p)||p<=0||dir*(p-(j?targets[j-1]:entry))<=0))continue;
    trade={id:++serial,dir,entry,stop,initial:stop,targets,hit:0};
    write(i,trade);out[dir===1?'buy':'sell'][i]=1;out.stage[i]=dir*4;setup=null;
    // Never assess stop/target against the entry candle: signal exists only at close.
  }
  return out;
}
export function calculateSMCSignals(bars,s={},ctx={}){
  const v=calculateSMC(bars,{...s,breakType:'close'},{...ctx,lastConfirmed:ctx.lastConfirmed===true});
  const seconds=intervalSeconds(ctx.interval);
  const filters={};
  if(s.htf===true){
    filters.bias15=completeBias(bars,v.confirmed,seconds,15,s.sessionMode==='india',3);
    filters.bias60=completeBias(bars,v.confirmed,seconds,60,s.sessionMode==='india',3);
  }
  if(s.mode==='combined')filters.mfe=calculateWickScience(bars,{setupTf:String(s.mfeTf??'5')},{interval:ctx.interval,lastConfirmed:ctx.lastConfirmed===true,tickSize:ctx.tickSize}).values;
  return signalFromEvents(bars,v,s,ctx,filters);
}
export function signalDrawings(bars,v,s={}){
  const trades=new Map();
  for(let i=0;i<bars.length;i++){
    const id=v.tradeId[i];if(id===null)continue;
    if(!trades.has(id))trades.set(id,{first:i,last:i,entry:v.entry[i],stop:v.initialStop[i],tp:v.tp3[i]});
    else trades.get(id).last=i;
  }
  if(s.showBoxes===false)return [];
  const out=[];
  for(const t of [...trades.values()].slice(-30)){
    if(t.first===t.last)continue;
    const a=bars[t.first].time,b=bars[t.last].time;
    for(const [price,color] of [[t.stop,'#ef4444'],[t.tp,'#16a34a']])out.push({kind:'box',from:{time:a,price:Math.max(t.entry,price)},to:{time:b,price:Math.min(t.entry,price)},fillColor:color,color,opacity:.08,lineWidth:1});
  }
  return out;
}
