/** QSYN causal SMC, adapted from https://github.com/joshyattridge/smart-money-concepts (MIT; see THIRD_PARTY_NOTICES). Not a literal batch-output port. */
export const SMC_ID='qsyn-smart-money-concepts';
export function calculateSMC(bars, settings={}, context={}) {
  const n=bars.length, v={};
  const keys=['confirmed','session','sessionHigh','sessionLow','prevDayHigh','prevDayLow','prevWeekHigh','prevWeekLow','prevMonthHigh','prevMonthLow','retracement','deepestRetracement','bullFvgTop','bullFvgBottom','bearFvgTop','bearFvgBottom','bullObTop','bullObBottom','bearObTop','bearObBottom','bullSweep','bearSweep'];
  for(const p of ['swing','internal']) for(const k of ['High','Low','HighClass','LowClass','Break','BreakLevel','BreakOrigin','EqualHigh','EqualLow']) keys.push(p+k);
  for(const k of keys)v[k]=Array(n).fill(null);
  const end=n-(context.lastConfirmed===true?0:1);
  if(context.transformed || end<=0)return v;
  const len=(x,d)=>Number.isInteger(Number(x))&&Number(x)>=1&&Number(x)<=100?Number(x):d;
  const states=[{p:'swing',l:len(settings.swingLength,10)},{p:'internal',l:len(settings.internalLength,5)}];
  for(const s of states)Object.assign(s,{hi:null,lo:null,trend:0,eqHi:null,eqLo:null});
  const tol=Number(settings.liquidityPercent??0.1);
  const pct=Number.isFinite(tol)&&tol>=0&&tol<=5?tol/100:.001;
  const zone=settings.sessionMode==='india'?330:0;
  const interval=/^(\d+)(s|m|h|d|w)$/.exec(String(context.interval??''));
  const seconds=interval?Number(interval[1])*({s:1,m:60,h:3600,d:86400,w:604800}[interval[2]]):0;
  const groups={day:null,week:null,month:null};
  let session=null, prevKey=null, retraceKey='', deepest=0, segment=0;
  const valid=b=>b&&Number.isSafeInteger(b.time)&&b.time>0&&['open','high','low','close'].every(k=>Number.isFinite(b[k]))&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
  function updateGroup(k,id,b,i){
    let g=groups[k];
    if(!g||g.id!==id){
      const prev=g&&!g.first?{high:g.high,low:g.low}:null;
      g=groups[k]={id,high:b.high,low:b.low,first:!g,prev};
    }else{g.high=Math.max(g.high,b.high);g.low=Math.min(g.low,b.low);}
    const p=k[0].toUpperCase()+k.slice(1);
    if(g.prev){v['prev'+p+'High'][i]=g.prev.high;v['prev'+p+'Low'][i]=g.prev.low;}
  }
  for(let i=0;i<end;i++){
    const b=bars[i];
    if(!valid(b)||i>0&&b.time<=bars[i-1]?.time){
      segment=i+1;for(const s of states)Object.assign(s,{hi:null,lo:null,trend:0,eqHi:null,eqLo:null});
      for(const k of Object.keys(groups))groups[k]=null;
      session=null;prevKey=null;retraceKey='';continue;
    }
    v.confirmed[i]=1;
    const gap=i>0&&seconds>0&&b.time-bars[i-1]?.time!==seconds;
    if(gap)segment=i;
    const d=new Date((b.time+zone*60)*1000), day=Math.floor((b.time+zone*60)/86400), minute=d.getUTCHours()*60+d.getUTCMinutes();
    if(seconds>0&&seconds<=86400){
      updateGroup('day',day,b,i);updateGroup('week',Math.floor((day+3)/7),b,i);updateGroup('month',d.getUTCFullYear()*12+d.getUTCMonth(),b,i);
    }
    if(seconds>0&&seconds<86400){
      // Explicit India cash hours or UTC reference windows; no DST claim.
      const sk=settings.sessionMode==='india'?(d.getUTCDay()>0&&d.getUTCDay()<6&&minute>=555&&minute<930?1:0):minute<540?1:minute<780?2:minute<1260?3:0;
      const key=day+':'+sk;
      if(sk){
        if(key!==prevKey)session={high:b.high,low:b.low};else{session.high=Math.max(session.high,b.high);session.low=Math.min(session.low,b.low);}
        v.session[i]=sk;v.sessionHigh[i]=session.high;v.sessionLow[i]=session.low;
      }
      prevKey=key;
    }
    if(i-2>=segment&&seconds>0){
      const a=bars[i-2],m=bars[i-1];
      if(m.close>m.open&&a.high<b.low){v.bullFvgTop[i]=b.low;v.bullFvgBottom[i]=a.high;}
      if(m.close<m.open&&a.low>b.high){v.bearFvgTop[i]=a.low;v.bearFvgBottom[i]=b.high;}
    }
    for(const s of states){
      const p=s.p,j=i-s.l;
      // Symmetric pivots are published at confirmation, not at the pivot.
      if(j-s.l>=segment){
        let high=true,low=true;
        for(let k=j-s.l;k<=i;k++)if(k!==j){
          if(bars[k].high>=bars[j].high)high=false;
          if(bars[k].low<=bars[j].low)low=false;
        }
        if(high&&!low){
          const price=bars[j].high,old=s.hi;
          v[p+'High'][i]=price;v[p+'HighClass'][i]=!old?0:price>old.price?1:price<old.price?-1:0;
          if(old&&Math.abs(price-old.price)<=Math.max(Math.abs(price),Math.abs(old.price))*pct){s.eqHi={price:Math.max(price,old.price)};v[p+'EqualHigh'][i]=s.eqHi.price;}
          s.hi={price,at:j,used:false};
        }else if(low&&!high){
          const price=bars[j].low,old=s.lo;
          v[p+'Low'][i]=price;v[p+'LowClass'][i]=!old?0:price>old.price?1:price<old.price?-1:0;
          if(old&&Math.abs(price-old.price)<=Math.max(Math.abs(price),Math.abs(old.price))*pct){s.eqLo={price:Math.min(price,old.price)};v[p+'EqualLow'][i]=s.eqLo.price;}
          s.lo={price,at:j,used:false};
        }
      }
      if(s.eqHi&&b.high>s.eqHi.price){
        if(p==='swing'&&b.close<=s.eqHi.price)v.bearSweep[i]=s.eqHi.price;
        s.eqHi=null;
      }
      if(s.eqLo&&b.low<s.eqLo.price){
        if(p==='swing'&&b.close>=s.eqLo.price)v.bullSweep[i]=s.eqLo.price;
        s.eqLo=null;
      }
      const wick=settings.breakType==='wick';
      const up=s.hi&&!s.hi.used&&(wick?b.high:b.close)>s.hi.price;
      const dn=s.lo&&!s.lo.used&&(wick?b.low:b.close)<s.lo.price;
      if(up&&dn){s.hi.used=s.lo.used=true;continue;} // unknown intrabar ordering
      if(!up&&!dn)continue;
      const dir=up?1:-1,level=up?s.hi:s.lo;
      v[p+'Break'][i]=dir*(s.trend!==0&&s.trend!==dir?2:1);
      v[p+'BreakLevel'][i]=level.price;v[p+'BreakOrigin'][i]=bars[level.at].time;
      level.used=true;s.trend=dir;
      if(p==='swing'){
        // Causal OB heuristic: most recent opposite candle before break;
        // bounded search, no invented volume, no institutional-order claim.
        for(let k=i-1;k>=Math.max(segment,i-100,level.at);k--){
          const c=bars[k];
          if(dir===1?c.close<c.open:c.close>c.open){
            const side=dir===1?'bullOb':'bearOb';
            v[side+'Top'][i]=c.high;v[side+'Bottom'][i]=c.low;break;
          }
        }
      }
    }
    const s=states[0];
    if(s.hi&&s.lo&&s.hi.price>s.lo.price){
      const key=s.hi.at+':'+s.lo.at,range=s.hi.price-s.lo.price;
      const value=100*(s.hi.at>s.lo.at?s.hi.price-b.close:b.close-s.lo.price)/range;
      if(key!==retraceKey){deepest=0;retraceKey=key;}
      v.retracement[i]=Math.max(0,value);deepest=Math.max(deepest,v.retracement[i]);v.deepestRetracement[i]=deepest;
    }
  }
  return v;
}
export function smcDrawings(bars,v,s={}){
  const out=[], active=[], ended=[], structure=[], liquidity=[], max=24;
  const colors={bullFvg:'#0891b2',bearFvg:'#a855f7',bullOb:'#16a34a',bearOb:'#ef4444'};
  const enabled=(k,d=true)=>s[k]??d;
  const anchor=(i,price)=>({time:bars[i].time,price});
  let last=-1;
  for(let i=0;i<bars.length;i++){
    if(v.confirmed[i]!==1)continue;
    last=i;const b=bars[i];
    for(let j=active.length-1;j>=0;j--){
      const z=active[j],bull=z.kind.startsWith('bull');
      const hit=bull?b.low<=z.top:b.high>=z.bottom;
      if(hit){z.end=i;ended.push(z);if(ended.length>80)ended.shift();active.splice(j,1);}
    }
    for(const kind of Object.keys(colors)){
      if(!enabled(kind.endsWith('Ob')?'ob':'fvg'))continue;
      const top=v[kind+'Top'][i],bottom=v[kind+'Bottom'][i];
      if(top===null||bottom===null||top<=bottom)continue;
      active.push({kind,top,bottom,start:i});
      if(active.length>max*4)active.shift();
    }
    for(const p of ['swing','internal']){
      if(!enabled(p))continue;
      const event=v[p+'Break'][i],price=v[p+'BreakLevel'][i],origin=v[p+'BreakOrigin'][i];
      if(event!==null&&enabled(Math.abs(event)===2?'choch':'bos')){
        const color=event>0?'#16a34a':'#ef4444';
        structure.push({kind:'line',from:{time:origin,price},to:anchor(i,price),color,lineWidth:1,lineStyle:p==='internal'?'dotted':'dashed'});
        if(structure.length>80)structure.shift();
      }
    }
    if(enabled('liquidity')){
      for(const side of ['High','Low']){
        const key='swingEqual'+side,price=v[key][i];
        if(price===null)continue;
        liquidity.push({side,price,start:i,end:null});
        if(liquidity.length>40)liquidity.shift();
      }
      for(const z of liquidity)if(z.end===null&&i>z.start&&(z.side==='High'?b.high>z.price:b.low<z.price))z.end=i;
    }
  }
  if(last<0)return [];
  for(const z of [...(enabled('mitigated')?ended:[]),...active]){
    const end=z.end??last;
    if(end===z.start)continue;
    const color=colors[z.kind],label=z.kind.startsWith('bull')?'Bullish':'Bearish';
    out.push({kind:'box',from:anchor(z.start,z.top),to:anchor(end,z.bottom),color,fillColor:color,opacity:z.end===undefined?.16:.045,text:label+' '+(z.kind.endsWith('Ob')?'OB':'FVG'),textColor:color,fontSize:10});
  }
  for(const z of liquidity){
    if(z.end!==null&&!enabled('mitigated'))continue;
    out.push({kind:'line',from:anchor(z.start,z.price),to:anchor(z.end??last,z.price),color:'#d97706',lineStyle:'dotted',lineWidth:1,extendRight:z.end===null});
  }
  return [...out,...structure];
}
