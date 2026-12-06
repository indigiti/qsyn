import assert from 'node:assert/strict';
import { INDIA_INDEX_MARKETS,findIndiaIndex,searchIndiaIndexes } from '../src/india-index-catalog.js';
import { QsynMarketsFeed,validIndexBarTime } from '../src/qsyn-markets-feed.js';
import {indexIntentFor,saveIndexIntent,consumeIndexIntent,privateIndexTarget} from '../src/private-index-intent.js';

const epoch=value=>Math.floor(Date.parse(value)/1000);
assert(validIndexBarTime(epoch('2026-10-09T09:15:00+05:30'),'1h'),'NSE 09:15 hourly bucket');
assert(validIndexBarTime(epoch('2026-10-09T00:00:00+05:30'),'1d'),'IST midnight daily bucket');
assert(!validIndexBarTime(epoch('2026-10-09T00:00:00Z'),'1d'),'UTC daily cannot replace IST daily');
assert(validIndexBarTime(epoch('2026-10-09T09:15:00+05:30'),'15m'),'IST intraday 15m alignment');
assert(!validIndexBarTime(epoch('2026-10-09T09:16:00+05:30'),'15m'),'reject misaligned minute');
assert.equal(INDIA_INDEX_MARKETS.length,7);
assert.equal(new Set(INDIA_INDEX_MARKETS.map(x=>x.id)).size,7);
assert.equal(findIndiaIndex('NSE_INDEX:index','NIFTY')?.name,'NIFTY 50');
assert.equal(findIndiaIndex('BSE_INDEX:index','SENSEX')?.name,'SENSEX');
assert.equal(findIndiaIndex('BSE_INDEX:index','BANKEX')?.name,'S&P BSE BANKEX');
assert.equal(searchIndiaIndexes('bankex')[0].symbol,'BANKEX');
assert.equal(findIndiaIndex('NSE_INDEX:index','SENSEX'),null);
assert.equal(searchIndiaIndexes('nifty').length,4);
assert.equal(searchIndiaIndexes('sEnSeX')[0].symbol,'SENSEX');
assert.equal(searchIndiaIndexes('doesnotexist').length,0);
const status=[];
const feed=new QsynMarketsFeed(s=>status.push(s));
const all=await feed.searchSymbols({query:''});
assert(all.some(x=>x.exchange==='BINANCE:spot' && x.symbol==='BTCUSDT'));
assert(all.some(x=>x.exchange==='NSE_INDEX:index' && x.symbol==='NIFTY'));
assert(all.some(x=>x.exchange==='BSE_INDEX:index' && x.symbol==='SENSEX'));
assert(all.some(x=>x.exchange==='BSE_INDEX:index' && x.symbol==='BANKEX'));
assert.equal((await feed.searchSymbols({query:'bank nifty'}))[0].symbol,'BANKNIFTY');

// A public index alias may cross an admin-login redirect. Private account,
// signing ticket, provider key and quotes must NEVER be written to storage.
const data=new Map(),storage={
  setItem(k,v){data.set(k,v);},getItem(k){return data.get(k)||null;},
  removeItem(k){data.delete(k);}
};
const handoff=indexIntentFor('NSE_INDEX','NIFTY');
assert.equal(handoff.id,'NSE_INDEX:index:NIFTY');
assert.equal(privateIndexTarget(handoff),'/qsyn/terminal/markets');
assert(saveIndexIntent(handoff,storage));
assert.equal(consumeIndexIntent(storage).id,handoff.id);
assert.equal(consumeIndexIntent(storage),null,'one-use handoff must be cleared');
assert.equal(saveIndexIntent({exchange:'NSE_INDEX',symbol:'../../foreign'},storage),false);
assert.equal(privateIndexTarget({exchange:'BSE_INDEX',symbol:'NIFTY'}),null);
assert(saveIndexIntent(indexIntentFor('BSE_INDEX','SENSEX'),storage));
assert.equal(consumeIndexIntent(storage).symbol,'SENSEX');
const originalFetch=globalThis.fetch, OriginalDate=globalThis.Date;
const fixedNow=OriginalDate.parse('2026-12-06T08:00:00+05:30');
try {
  globalThis.Date=class extends OriginalDate {
    constructor(...args){super(...(args.length?args:[fixedNow]));}
    static now(){return fixedNow;}
  };
  const blockedEvents=[];
  const blockedFeed=new QsynMarketsFeed(()=>{},{
    onBlockedIndex:item=>blockedEvents.push(item),
  });
  let blockedPrivateRequests=0;
  globalThis.fetch=async url=>{
    if(String(url).includes('/personal-index/history'))blockedPrivateRequests++;
    return {ok:false,status:401};
  };
  const indexReq={exchange:'NSE_INDEX:index',symbol:'NIFTY',interval:'1m'};
  assert.deepEqual(await blockedFeed.getBars(indexReq),[],
    'anonymous homepage must not reveal Upstox candles');
  assert.equal(blockedPrivateRequests,0,
    'anonymous visitor cannot request Rust personal history without verified session');
  assert.equal(blockedEvents[0].symbol,'NIFTY');
  assert.equal(blockedEvents[0].exchange,'NSE_INDEX');
  assert.equal(blockedEvents.length,1);
  assert.deepEqual(await blockedFeed.getBars(indexReq),[]);
  assert.equal(blockedEvents.length,1,'blocked index state must not repeat');
  blockedFeed.destroy();

  // A missing token is distinct from an edge denial or an unavailable proof.
  for(const [status,body,expected] of [
    [403,null,'authorization'],[503,null,'history'],
    [200,{schema:'invalid'},'history'],
    [200,{schema:'QSYN-INDEX-HISTORICAL-PROOF/1',token_present:false,
      csrf:'a'.repeat(64),suggested_day_ist:'2026-12-04',trading_enabled:false},'token']
  ]){
    const events=[];let historyCalls=0;
    globalThis.fetch=async url=>{
      if(url==='/qsyn/api/v1/owner-index/status')return {ok:false,status:403};
      if(url==='/qsyn/api/v1/admin/upstox/index-history-proof')
        return {ok:status===200,status,json:async()=>body};
      historyCalls++;throw Error('unexpected history request');
    };
    const f=new QsynMarketsFeed(()=>{},{onBlockedIndex:x=>events.push(x)});
    assert.deepEqual(await f.getBars(indexReq),[]);
    assert.equal(events[0].reason,expected);
    assert.equal(historyCalls,0);
    f.destroy();
  }

  // An explicitly allowlisted personal viewer can chart all seven indices
  // without an administrator session. Its endpoints stay separate from admin.
  const ownerSymbols=[],ownerRequests=[];
  let ownerStatusCalls=0;
  globalThis.fetch=async (url,opts={})=>{
    if(url==='/qsyn/api/v1/owner-index/status'){
      ownerStatusCalls++;
      return {ok:true,status:200,json:async()=>({
        schema:'QSYN-PERSONAL-INDEX-OWNER-VIEWER/1',
        access:'owner-ip-allowlist',
        trading_enabled:false,public_redistribution_allowed:false,
        suggested_day_ist:'2026-10-09',
        symbols:INDIA_INDEX_MARKETS.map(item=>item.symbol)
      })};
    }
    if(url==='/qsyn/api/v1/owner-index/history'){
      assert.equal(opts.method,'POST');
      assert.equal(opts.credentials,'same-origin');
      assert.equal(opts.headers['X-QSYN-View-Only'],'1');
      assert.equal('X-CSRF-Token' in opts.headers,false,
        'owner read-only requests must not require admin CSRF');
      const payload=JSON.parse(opts.body);
      assert.deepEqual(Object.keys(payload).sort(),['day','symbol']);
      ownerSymbols.push(payload.symbol);
      ownerRequests.push(url);
      return {ok:true,status:200,json:async()=>({
        schema:'QSYN-UPSTOX-RUST-INDEX-HISTORY/1',
        source:'upstox_v3_rust_history',symbol:payload.symbol,
        day_ist:payload.day,interval:'1m',
        volume_available:false,volume_status:'not_applicable_index',
        public_redistribution_allowed:false,trading_enabled:false,
        bars:[{time:epoch(payload.day+'T09:15:00+05:30'),
          open:25000,high:25002,low:24998,close:25001,volume:0}]
      })};
    }
    throw Error('OWNER_VIEWER_SHOULD_NOT_CALL_'+url);
  };
  const ownerFeed=new QsynMarketsFeed();
  for(const index of INDIA_INDEX_MARKETS){
    const bars=await ownerFeed.getBars({
      exchange:index.exchange+':index',symbol:index.symbol,interval:'1m'
    });
    assert.equal(bars.length,1,'owner viewer must show '+index.symbol+' without login');
  }
  assert.deepEqual(new Set(ownerSymbols),
    new Set(INDIA_INDEX_MARKETS.map(index=>index.symbol)));
  assert.equal(ownerRequests.length,7);
  assert.equal(ownerStatusCalls,1,'one owner authorization check per feed instance');
  ownerFeed.destroy();

  let proofCalls=0,historyCalls=0,publicIndexRequests=0;
  const scoped=[];
  globalThis.fetch=async (url,opts)=>{
    if(String(url).includes('/india/bars')){publicIndexRequests++;throw Error('PUBLIC_INDEX_ENDPOINT_USED');}
    if(url==='/qsyn/api/v1/admin/upstox/index-history-proof'){
      proofCalls++;
      assert.equal(opts.credentials,'same-origin');
      return {ok:true,status:200,json:async()=>({
        schema:'QSYN-INDEX-HISTORICAL-PROOF/1',token_present:true,
        csrf:'a'.repeat(64),suggested_day_ist:'2026-10-09',
        trading_enabled:false
      })};
    }
    if(url==='/qsyn/api/v1/admin/upstox/personal-index/history'){
      historyCalls++;
      assert.equal(opts.method,'POST');
      assert.equal(opts.credentials,'same-origin');
      assert.equal(opts.headers['X-CSRF-Token'],'a'.repeat(64));
      const body=JSON.parse(opts.body);
      assert.deepEqual(Object.keys(body).sort(),['day','symbol']);
      scoped.push(body.symbol);
      const start=epoch(body.day+'T09:15:00+05:30');
      const bars=Array.from({length:375},(_,n)=>{
        const p=25000+n/10;
        return {time:start+n*60,open:p,high:p+2,low:p-2,close:p+1,volume:0};
      });
      return {ok:true,status:200,json:async()=>({
        schema:'QSYN-UPSTOX-RUST-INDEX-HISTORY/1',
        source:'upstox_v3_rust_history',
        symbol:body.symbol,day_ist:body.day,interval:'1m',
        bars,volume_available:false,volume_status:'not_applicable_index',
        public_redistribution_allowed:false,trading_enabled:false
      })};
    }
    throw Error('UNEXPECTED_ENDPOINT_'+url);
  };
  const statuses=[],events=[];
  const authed=new QsynMarketsFeed(s=>statuses.push(s),{
    onBlockedIndex:item=>events.push(item)
  });
  const minute=await authed.getBars(indexReq);
  assert.equal(minute.length,375,'homepage must show entire authenticated Rust session');
  assert.equal(minute[0].time%60,0);
  assert.equal(minute[374].close,25000+374/10+1);
  assert.equal(historyCalls,1);
  assert.equal(proofCalls,1);
  assert.equal(publicIndexRequests,0);
  assert(events.some(item=>item===null),'personal chart must clear obsolete approval popup');
  const quarter=await authed.getBars({...indexReq,interval:'15m'});
  assert.equal(quarter.length,25,'15m homepage bars aggregate real Upstox 1m source');
  assert.equal(quarter[0].open,minute[0].open);
  assert.equal(quarter[0].close,minute[14].close);
  assert.equal(quarter[0].high,Math.max(...minute.slice(0,15).map(b=>b.high)));
  const hour=await authed.getBars({...indexReq,interval:'1h'});
  assert.equal(hour.length,7);
  assert.equal(hour[0].time,minute[0].time,'1h candles start at 09:15 IST');
  assert.equal(hour[0].close,minute[59].close);
  const daily=await authed.getBars({...indexReq,interval:'1d'});
  assert.equal(daily.length,1);
  assert(validIndexBarTime(daily[0].time,'1d'));
  assert.equal(daily[0].close,minute.at(-1).close);
  const historyBeforeScroll=historyCalls;
  const older=await authed.getBarsPage({...indexReq,before:minute[0].time,countBack:300});
  assert.equal(older.bars.length,300,'native left-scroll appends older real Rust candles');
  // The newest completed weekday depends on when CI runs; never pin this
  // cursor to an October 2026 fixture date.
  let priorDay=minute[0].time-86400;
  while ([0,6].includes(new Date((priorDay+19800)*1000).getUTCDay()))
    priorDay-=86400;
  const priorDayIst=new Date((priorDay+19800)*1000).toISOString().slice(0,10);
  assert.equal(older.bars[0].time,epoch(priorDayIst+'T10:30:00+05:30'));
  assert.equal(older.bars.at(-1).time,epoch(priorDayIst+'T15:29:00+05:30'));
  assert(older.bars.every(b=>b.time<minute[0].time));
  assert.equal(older.nextBefore,older.bars[0].time);
  assert.equal(older.hasMore,true);
  assert.equal(historyCalls,historyBeforeScroll+1,'older page fetches one bounded Rust trading day');
  const olderAgain=await authed.getBarsPage({...indexReq,before:minute[0].time,countBack:300});
  assert.deepEqual(olderAgain,older,'repeated native history cursor is stable');
  assert.equal(historyCalls,historyBeforeScroll+1,'day cache prevents duplicate provider requests');
  const olderMinute=await authed.getBarsPage({...indexReq,before:older.nextBefore,countBack:300});
  assert.equal(olderMinute.bars.length,300,'cursor continues beyond one market session');
  assert(olderMinute.bars.at(-1).time<older.nextBefore);
  assert.equal(historyCalls,historyBeforeScroll+2,'overlapping older day is served from local cache');
  assert.deepEqual(await authed.getBarsPage({...indexReq,before:epoch('2021-12-31T00:00:00+05:30')}),
    {bars:[],hasMore:false},'provider minimum historical date is enforced');
  assert.equal(publicIndexRequests,0,'index pagination never touches public crypto provider');
  const sensex=await authed.getBars({exchange:'BSE_INDEX:index',symbol:'SENSEX',interval:'1m'});
  assert.equal(sensex.length,375);
  assert(scoped.includes('NIFTY')&&scoped.includes('SENSEX'));
  const bankex=await authed.getBars({exchange:'BSE_INDEX:index',symbol:'BANKEX',interval:'1m'});
  assert.equal(bankex.length,375);
  assert(scoped.includes('BANKEX'));
  assert.deepEqual(await authed.getBars({exchange:'BSE_INDEX:index',symbol:'BANKEX',interval:'1s'}),[],
    'Upstox has no historical 1s BANKEX candles; live stream must supply updates');
  assert.equal(proofCalls,1,'one cached admin proof per browser feed instance');
  authed.destroy();

  // An empty current/upcoming session must not disable today's live socket.
  // Read previous genuine trading-day history through the independent Rust
  // historical path while retaining the original current-day feed.
  const fallbacks=[],liveSessions=[];
  const fallbackFeed=new QsynMarketsFeed();
  fallbackFeed._proof=async()=>({csrf:'a'.repeat(64),suggested_day_ist:'2026-10-09'});
  fallbackFeed._session=(_instrument,day)=>{
    liveSessions.push(day);
    return {getBars:async()=>[]};
  };
  fallbackFeed._historicalDay=async (_instrument,day)=>{
    fallbacks.push(day);
    const start=epoch(day+'T09:15:00+05:30');
    return Array.from({length:375},(_,n)=>({
      time:start+n*60,open:25100,high:25102,low:25099,close:25101,volume:0
    }));
  };
  const fallbackBars=await fallbackFeed.getBars(indexReq);
  assert.equal(fallbackBars.length,375,'empty latest session uses actual earlier Rust candles');
  assert.equal(liveSessions.length,1,'older-history fallback must preserve live session');
  assert.equal(fallbacks.length,1,'first available real trading day stops lookback');
  assert(fallbackBars.every(b=>b.time<Math.floor(Date.now()/1000)));
  fallbackFeed.destroy();

  // Initial history must include the preceding trading weekday without
  // depending on the wall clock date at which CI is executed.
  const continuity=new QsynMarketsFeed(()=>{}, {initialPriorSession:true});
  continuity._proof=async()=>({csrf:'a'.repeat(64),suggested_day_ist:'2026-10-09'});
  // The owner proof is deliberately stale. Freeze a Sunday and assert the
  // actual requested date independently of the production date selector.
  const currentDay='2026-12-04', previousDay='2026-12-03';
  const requestedDays=[];
  const buildDay=day=>{
    const first=epoch(day+'T09:15:00+05:30');
    return Array.from({length:375},(_,n)=>({
      time:first+n*60,open:25100,high:25102,low:25099,close:25101,volume:0
    }));
  };
  continuity._session=(_instrument,day)=>{
    assert.equal(day,currentDay,'Sunday must request Friday despite stale proof');
    return {getBars:async()=>buildDay(day)};
  };
  continuity._historicalDay=async(_instrument,day)=>{
    requestedDays.push(day);
    return buildDay(day);
  };
  const contiguous=await continuity.getBars(indexReq);
  assert.equal(contiguous.length,750,'chart widget without countBack still gets two real sessions');
  assert.equal(contiguous[0].time,epoch(previousDay+'T09:15:00+05:30'));
  assert.equal(contiguous.at(-1).time,epoch(currentDay+'T15:29:00+05:30'));
  assert.deepEqual(requestedDays,[previousDay]);
  // OpenAlgo refreshes its entire requested time window. A noCache
  // refresh spanning the previous session must return that session again,
  // or the controller removes it as an absent part of the replacement.
  const repaired=await continuity.getBars({...indexReq,
    noCache:true,from:epoch(previousDay+'T09:15:00+05:30'),
    to:epoch(currentDay+'T15:29:00+05:30'),countBack:750});
  assert.equal(repaired.length,750,'refresh must keep all real preceding candles');
  assert.equal(repaired[0].time,epoch(previousDay+'T09:15:00+05:30'));
  assert.equal(repaired.at(-1).time,epoch(currentDay+'T15:29:00+05:30'));
  assert.deepEqual(requestedDays,[previousDay,previousDay],
    'same previous-day cache serves refresh without a second provider request');
  // A failed older-session repair must fail closed (return no replacement),
  // not drop the 375 valid prior-day bars already drawn.
  continuity._historicalDay=async()=>{throw Error('INDEX_HISTORY_TRANSIENT_FAILURE');};
  assert.deepEqual(await continuity.getBars({...indexReq,noCache:true,
    from:epoch(previousDay+'T09:15:00+05:30')}),[],
    'failed refresh retains upstream controller history');
  const holidayReads=[];
  continuity._historicalDay=async(_instrument,day)=>{
    holidayReads.push(day);
    return day===previousDay?[]:buildDay(day);
  };
  const afterHoliday=await continuity.getBars(indexReq);
  assert.equal(afterHoliday.length,750,'weekday holiday must not hide last real session');
  assert.equal(holidayReads.length,2);
  assert.equal(holidayReads[0],previousDay);
  continuity._historicalDay=async()=>{throw Error('PRIVATE_INDEX_ACCESS_DENIED');};
  assert.deepEqual(await continuity.getBars(indexReq),[],
    'prior history denial discards even the successful current-day response');
  assert.equal(continuity.personalBars.size,0);
  assert.equal(continuity.indexHistoryDays.size,0);
  continuity.destroy();

  const rollover=new QsynMarketsFeed();
  const rolloverInstrument=findIndiaIndex(indexReq.exchange,indexReq.symbol);
  const proofCsrf='a'.repeat(64);
  const previousFeed=rollover._session(rolloverInstrument,previousDay,proofCsrf);
  rollover.personalBars.set(rolloverInstrument.id,buildDay(previousDay));
  rollover._session(rolloverInstrument,currentDay,proofCsrf);
  assert.equal(previousFeed.closed,true);
  assert.equal(rollover.personalBars.get(rolloverInstrument.id).length,375,
    'same-scope rollover retains verified bars while replacement loads');
  rollover._session(rolloverInstrument,currentDay,'b'.repeat(64));
  assert.equal(rollover.personalBars.has(rolloverInstrument.id),false,
    'changed proof must not reuse retained candles');
  rollover.destroy();

  const missing=new QsynMarketsFeed();
  missing._proof=async()=>({csrf:'a'.repeat(64),suggested_day_ist:'2026-10-09'});
  missing._session=()=>({getBars:async()=>buildDay(currentDay)});
  missing._historicalDay=async()=>[];
  const preserved=await missing.getBars({...indexReq,countBack:750});
  assert.equal(preserved.length,375,'missing prior day preserves valid candles');
  assert.equal(preserved[0].time,epoch(currentDay+'T09:15:00+05:30'));
  missing.destroy();

  let fallbackTriggered=false;
  const failedFeed=new QsynMarketsFeed();
  failedFeed._proof=async()=>({csrf:'a'.repeat(64),suggested_day_ist:'2026-10-09'});
  failedFeed._session=()=>({getBars:async()=>{throw Error('RUST_HISTORY_REJECTED');}});
  failedFeed._historicalDay=async()=>{fallbackTriggered=true;return [];};
  assert.deepEqual(await failedFeed.getBars(indexReq),[],
    'failed authenticated Upstox history cannot be replaced with another source');
  assert.equal(fallbackTriggered,false,'provider errors must not trigger a request storm');
  failedFeed.destroy();
} finally {
  globalThis.fetch=originalFetch;
  globalThis.Date=OriginalDate;
  feed.destroy();
}
console.log('PASS: private Rust 375-bar indices render on homepage only with QSYN administrator access');
