import {registerIndicator} from 'openalgo-charts';
import {calculateSMCSignals,signalDrawings,SMC_SIGNALS_ID} from './smc-signals-core.js';
export {SMC_SIGNALS_ID};
const plot=(key,title,color)=>({key,type:'step',title,style:{color,lineWidth:1.5}});
const events=[['buy','BUY'],['sell','SELL'],['hit1','TP1 touched'],['hit2','TP2 touched'],['hit3','TP3 touched'],['stopped','SL touched'],['unknown','Data gap — outcome unknown']];
export function smcSignalsDescriptor(){
  return {id:SMC_SIGNALS_ID,name:'QSYN SMC Pro – Signals & Targets',category:'QSYN Custom',placement:'onchart',markerAnchor:'price',
    inputs:[
      {key:'swingLength',type:'number',label:'Swing length',default:10,min:1,max:100,step:1},
      {key:'internalLength',type:'number',label:'Internal length',default:5,min:1,max:100,step:1},
      {key:'liquidityPercent',type:'number',label:'Equal level tolerance (%)',default:0.1,min:0,max:5,step:.05},
      {key:'expiry',type:'number',label:'Setup expiry (bars)',default:80,min:3,max:500,step:1},
      {key:'bufferPct',type:'number',label:'SL buffer (%)',default:.02,min:0,max:5,step:.01},
      {key:'targetMode',type:'select',label:'Targets',default:'fixed',options:[{value:'fixed',label:'Fixed R multiples'},{value:'liquidity',label:'Confirmed liquidity levels'}]},
      ...[['rr1','TP1 (R)',1],['rr2','TP2 (R)',2],['rr3','TP3 (R)',3]].map(([key,label,def])=>({key,label,type:'number',default:def,min:.1,max:20,step:.1})),
      {key:'minRR',type:'number',label:'Minimum final reward/risk',default:2,min:1,max:10,step:.5},
      {key:'htf',type:'boolean',label:'Require completed 15m and 1h bias',default:false,tooltip:'Only on lower, evenly divisible intraday intervals; insufficient complete history suppresses signals.'},
      {key:'sessionMode',type:'select',label:'HTF session alignment',default:'india',options:[{value:'india',label:'India cash (09:15 IST)'},{value:'utc',label:'UTC continuous'}]},
      {key:'mode',type:'select',label:'Signal mode',default:'smc',options:[{value:'smc',label:'SMC only'},{value:'combined',label:'SMC + Wick Science MFE'}]},
      {key:'mfeTf',type:'select',label:'MFE setup TF',default:'5',options:['3','5','15'].map(value=>({value,label:value+'m'}))},
      {key:'mfeWindow',type:'number',label:'MFE confirmation window (bars)',default:5,min:1,max:30,step:1},
      {key:'breakEven',type:'boolean',label:'Move stop to entry after TP1',default:false},
      {key:'showBoxes',type:'boolean',label:'Show risk/reward boxes',default:true},
    ],
    plots:[plot('entry','Signal close','#64748b'),plot('stop','Stop','#ef4444'),plot('tp1','TP1','#22c55e'),plot('tp2','TP2','#16a34a'),plot('tp3','TP3','#15803d')],
    calc:(bars,s,_store,ctx)=>calculateSMCSignals(bars,s,{interval:ctx?.interval,lastConfirmed:ctx?.barState?.isConfirmed===true,transformed:ctx?.transformed,tickSize:ctx?.tickSize}),
    draws:({bars,values,settings})=>signalDrawings(bars,values,settings),
    markers:({bars,values})=>{
      const out=[];
      for(let i=0;i<bars.length;i++)for(const [key,label] of events){
        const event=values[key][i];if(event===null)continue;
        const up=key==='buy'||(key!=='sell'&&event===1);
        out.push({time:bars[i].time,position:up?'belowBar':'aboveBar',shape:up?'labelUp':'labelDown',size:'small',color:key==='buy'||key.startsWith('hit')?'#16a34a':key==='unknown'?'#d97706':'#ef4444',text:label,textColor:'#ffffff'});
      }
      return out.slice(-180);
    },
    alerts:events.map(([key,label])=>({id:key,title:'SMC Pro: '+label,frequency:'onBarClose',when:({values,index})=>values[key][index]!==null}))
  };
}
export function registerSMCSignals(){registerIndicator(smcSignalsDescriptor());}
