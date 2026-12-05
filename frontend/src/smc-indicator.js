import {registerIndicator} from 'openalgo-charts';
import {calculateSMC,smcDrawings,SMC_ID} from './smc-core.js';
export {SMC_ID};
const switches=[['bos','Break of structure',true],['choch','Change of character',true],['internal','Internal structure',true],['swing','Swing structure',true],['ob','Order blocks',true],['fvg','Fair value gaps',true],['liquidity','Liquidity sweeps',true],['previousLevels','Previous day/week/month (loaded bars)',false],['sessions','Session zones',true],['mitigated','Show mitigated zones',true]];
const levelPlots=['Day','Week','Month'].flatMap(period=>['High','Low'].map(side=>({key:'prev'+period+side,type:'step',title:'Previous '+period+' '+side,style:{color:side==='High'?'#d97706':'#0891b2',lineWidth:1,lineStyle:'dotted'}})));
const sessions=['High','Low'].map(side=>({key:'session'+side,type:'step',title:'Session '+side,style:{color:'#64748b',lineWidth:1}}));
export function smcDescriptor(){
  return {id:SMC_ID,name:'QSYN Smart Money Concepts',category:'QSYN Custom',placement:'onchart',markerAnchor:'price',
    inputs:[...switches.map(([key,label,def])=>({key,label,type:'boolean',default:def})),
      {key:'swingLength',type:'number',label:'Swing length',default:10,min:1,max:100,step:1},
      {key:'internalLength',type:'number',label:'Internal length',default:5,min:1,max:100,step:1},
      {key:'liquidityPercent',type:'number',label:'Equal level tolerance (%)',default:0.1,min:0,max:5,step:0.05},
      {key:'breakType',type:'select',label:'Break confirmation',default:'close',options:[{value:'close',label:'Candle close'},{value:'wick',label:'Wick on closed candle'}]},
      {key:'sessionMode',type:'select',label:'Session calendar',default:'utc',options:[{value:'utc',label:'UTC reference windows (fixed)'},{value:'india',label:'India cash (IST)'}]}],
    plots:[...levelPlots,...sessions],
    calc:(bars,s,_store,ctx)=>{
      const v=calculateSMC(bars,s,{lastConfirmed:ctx?.barState?.isConfirmed===true,interval:ctx?.interval,transformed:ctx?.transformed});
      if(!s.previousLevels)for(const p of levelPlots)v[p.key].fill(null);
      if(s.sessions===false)for(const p of sessions)v[p.key].fill(null);
      return v;
    },
    draws:({bars,values,settings})=>smcDrawings(bars,values,settings),
    background:({values,settings})=>values.session.map(x=>settings.sessions===false||x===null?null:['#64748b12','#2563eb12','#a855f712'][x-1]),
    markers:({bars,values:v,settings:s})=>{
      const out=[];
      const add=(i,up,text,color)=>out.push({time:bars[i].time,position:up?'belowBar':'aboveBar',shape:up?'labelUp':'labelDown',size:'small',text,color,textColor:'#ffffff'});
      for(let i=0;i<bars.length;i++){
        for(const p of ['swing','internal']){
          if(s[p]===false)continue;
          const event=v[p+'Break'][i];
          if(event!==null&&s[Math.abs(event)===2?'choch':'bos']!==false)add(i,event>0,(p==='internal'?'i':'')+(Math.abs(event)===2?'CHoCH':'BOS'),event>0?'#16a34a':'#ef4444');
          if(v[p+'High'][i]!==null)add(i,false,(p==='internal'?'i':'')+({1:'HH','-1':'LH',0:'H'}[v[p+'HighClass'][i]]),'#64748b');
          if(v[p+'Low'][i]!==null)add(i,true,(p==='internal'?'i':'')+({1:'HL','-1':'LL',0:'L'}[v[p+'LowClass'][i]]),'#64748b');
        }
        if(s.liquidity!==false&&v.bullSweep[i]!==null)add(i,true,'SSL sweep','#d97706');
        if(s.liquidity!==false&&v.bearSweep[i]!==null)add(i,false,'BSL sweep','#d97706');
      }
      return out.slice(-200);
    },
    alerts:['swing','internal'].flatMap(p=>[1,-1,2,-2].map(code=>({id:p+code,title:'SMC '+p+' '+(code>0?'bullish ':'bearish ')+(Math.abs(code)===2?'CHoCH':'BOS'),frequency:'onBarClose',when:({values,index,settings})=>settings[p]!==false&&settings[Math.abs(code)===2?'choch':'bos']!==false&&values[p+'Break'][index]===code})))
  };
}
export function registerSMC(){registerIndicator(smcDescriptor());}
