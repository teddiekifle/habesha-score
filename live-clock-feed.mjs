// Optional documented DataSportsAPI live board. One shared request for all viewers.
// No scheduled-kickoff clock inference, and no per-match requests.
import {boundedJson} from './defensive.mjs';
import {findFixture} from './integrations.mjs';

const TTL=120000, MAX_DAILY=100;
const validScore=n=>Number.isInteger(n)&&n>=0&&n<=99;
const countryName=s=>String(s||'').toLowerCase().trim();
export function canRefreshClock(m,now=Date.now()){
  const kickoff=Date.parse(m.utcDate);
  return ['IN_PLAY','LIVE','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT','TIMED','SCHEDULED'].includes(m.status)&&Number.isFinite(kickoff)&&now>=kickoff&&now-kickoff<4*3600000;
}
export function matchLiveClock(m,rows,observedAt){
  if(!canRefreshClock(m,observedAt))return m;
  const candidates=rows.filter(r=>r?.sport==='football'&&
    Math.abs(Date.parse(r.startTime)-Date.parse(m.utcDate))<=30*60000&&
    (!r.league?.country?.name||!m.area?.name||['europe','world','international'].includes(countryName(m.area.name))||countryName(r.league.country.name)===countryName(m.area.name)))
    .map(r=>({fixture:{date:r.startTime},teams:{home:r.home,away:r.away},row:r}));
  const f=findFixture(m,candidates)?.row;
  if(!f||f.status?.type!=='inprogress')return m;
  const home=f.homeScore?.current,away=f.awayScore?.current;
  if(!validScore(home)||!validScore(away))return m;
  const s=f.status, c=f.clock;
  const first=s.period==='period1',second=s.period==='period2';
  // Only ordinary halves are timed here; other periods retain their normal provider.
  if(!first&&!second)return m;
  if(s.phase==='break'&&first)return {...m,status:'PAUSED',category:'live',live:true,score:{home,away},providerPhase:'HT',providerMinute:null,providerSeconds:null,providerExtra:null,minute:null,periodClock:{phase:'HT',observedAt,validUntil:observedAt+TTL+30000},clockSource:'DataSportsAPI'};
  if(s.phase!=='inprogress')return m;
  const start=Date.parse(c?.periodStartedAt),offset=c?.periodOffsetSeconds,end=c?.periodEndSeconds,extra=c?.maxExtraSeconds;
  if(!Number.isFinite(start)||start>observedAt||offset!==(first?0:2700)||end!==(first?2700:5400))return m;
  const maxExtra=Number.isInteger(extra)&&extra>=0&&extra<=1800?extra:0;
  if(offset+(observedAt-start)/1000>end+maxExtra)return m;
  return {...m,status:'IN_PLAY',category:'live',live:true,score:{home,away},providerPhase:second?'2H':'1H',providerMinute:null,providerSeconds:null,providerExtra:null,minute:null,clockSource:'DataSportsAPI',periodClock:{start,offset,end,maxExtra,observedAt,validUntil:observedAt+TTL+30000}};
}
export function createLiveClockFeed({key,fetcher=fetch,now=Date.now}={}){
  let cache=null,pending=null,lastAttempt=-Infinity,day='',calls=0;
  async function board(){
    if(!key)return null;
    const t=now();
    if(cache&&t-cache.at<TTL)return cache;
    if(pending)return pending;
    if(t-lastAttempt<TTL)return null;
    const today=new Date(t).toISOString().slice(0,10);
    if(today!==day){day=today;calls=0;}
    if(calls>=MAX_DAILY)return null;
    lastAttempt=t;calls++;
    pending=(async()=>{
      try{
        const r=await fetcher('https://api.datasportsapi.com/v2/livescores?sport=football',{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!r.ok)return null;
        const d=await boundedJson(r,8*1024*1024);
        if(!Array.isArray(d.data))return null;
        cache={at:now(),rows:d.data};return cache;
      }catch{return null;}finally{pending=null;}
    })();
    return pending;
  }
  return {configured:!!key,async enrich(matches){
    if(!key||!matches.some(m=>canRefreshClock(m,now())))return matches;
    const b=await board();
    return b?matches.map(m=>matchLiveClock(m,b.rows,b.at)):matches;
  }};
}
