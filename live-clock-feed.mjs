import {rankRatings} from './public/player-ratings.js';
import {playerHeightCm} from './public/player-directory.js';
// Optional documented DataSportsAPI live board. One shared request for all viewers.
// No scheduled-kickoff clock inference. Detailed requests share the daily budget.
import {boundedJson} from './defensive.mjs';
import {findFixture} from './integrations.mjs';
import {createDataSportsLeagues} from './datasports-leagues.mjs';
import {publicError} from './defensive.mjs';

const TTL=120000, MAX_DAILY=100;
const validScore=n=>Number.isInteger(n)&&n>=0&&n<=99;
const countryName=s=>String(s||'').toLowerCase().trim();
export function canRefreshClock(m,now=Date.now()){
  const kickoff=Date.parse(m.utcDate);
  return ['IN_PLAY','LIVE','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT','TIMED','SCHEDULED'].includes(m.status)&&Number.isFinite(kickoff)&&now>=kickoff&&now-kickoff<4*3600000;
}
function matchDataSportsFixture(m,rows){
  const candidates=rows.filter(r=>r?.sport==='football'&&
    Math.abs(Date.parse(r.startTime)-Date.parse(m.utcDate))<=30*60000&&
    (!r.league?.country?.name||!m.area?.name||['europe','world','international'].includes(countryName(m.area.name))||countryName(r.league.country.name)===countryName(m.area.name)))
    .map(r=>({fixture:{date:r.startTime},teams:{home:r.home,away:r.away},row:r}));
  return findFixture(m,candidates)?.row??null;
}
export function matchLiveClock(m,rows,observedAt){
  if(!canRefreshClock(m,observedAt))return m;
  const f=matchDataSportsFixture(m,rows);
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
// Only confirmed starting elevens are presented as official lineups.
export function mapDataSportsLineups(d){
  if(d?.confirmed!==true)return null;
  const lineups={},formations={},substitutes={};
  for(const side of ['home','away']){
    const rows=Array.isArray(d[side]?.players)?d[side].players:[];
    const map=p=>({name:p.player.name,shirtNumber:p.jerseyNumber??null,number:p.jerseyNumber??null,position:p.position??null,heightCm:playerHeightCm(p.heightCm),photo:p.player.image??null,providerPlayerId:p.player.id,captain:p.captain===true});
    const valid=p=>typeof p?.player?.name==='string'&&p.player.name.trim()&&Number.isInteger(p.player.id);
    lineups[side]=rows.filter(p=>p.substitute===false&&valid(p)).map(map);
    if(lineups[side].length!==11||new Set(lineups[side].map(p=>p.providerPlayerId)).size!==11)return null;
    substitutes[side]=rows.filter(p=>p.substitute===true&&valid(p)).map(map);
    formations[side]=typeof d[side]?.formation==='string'&&/^\d(?:-\d){1,4}$/.test(d[side].formation)?d[side].formation:null;
  }
  return {lineups,formations,substitutes,lineupSource:'DataSportsAPI'};
}
// Map actual recorded incidents; never synthesize a scorer or minute from the score.
export function mapDataSportsEvents(rows,m){
  const details={regular:'Goal',ownGoal:'Own goal',penalty:'Penalty',yellow:'Yellow card',secondYellow:'Second yellow card',red:'Red card',injury:'Injury'};
  return (Array.isArray(rows)?rows:[]).filter(x=>x&&!x.rescinded&&['goal','card','substitution'].includes(x.type)&&['home','away'].includes(x.side)).map(x=>({
    minute:Number.isInteger(x.minute)&&x.minute>=0&&x.minute<=180?x.minute:null,
    extra:Number.isInteger(x.addedMinute)&&x.addedMinute>0?x.addedMinute:null,
    team:m[x.side]?.name,player:x.type==='substitution'?x.playerIn?.name:x.player?.name||x.playerName||null,
    type:x.type==='goal'?'Goal':x.type==='card'?'Card':'Substitution',
    detail:x.type==='substitution'?(x.playerOut?.name?'For '+x.playerOut.name:'Substitution'):details[x.detail]||(x.type==='goal'?'Goal':'Card'),
    assist:Array.isArray(x.assists)?x.assists.map(a=>a.name).filter(Boolean).join(', ')||null:null
  }));
}
export function mapDataSportsStatistics(d){
  const all=(Array.isArray(d?.periods)?d.periods:[]).find(p=>p.period==='all'),home={},away={};
  for(const group of all?.groups||[])for(const x of group.items||[]){
    if(typeof x.name!=='string'||!x.name.trim()||!Number.isFinite(x.home?.value)||!Number.isFinite(x.away?.value)||x.home.value<0||x.away.value<0)continue;
    // Ratios represent successful attempts, not percentages. Keep them out of a simple comparison.
    if(x.kind&&x.kind!=='value')continue;
    home[x.name]=x.key==='ballPossession'?x.home.value+'%':x.home.value;away[x.name]=x.key==='ballPossession'?x.away.value+'%':x.away.value;
  }
  return Object.keys(home).length?{home,away}:null;
}
export function createLiveClockFeed({key,fetcher=fetch,now=Date.now}={}){
  let cache=null,pending=null,lastAttempt=-Infinity,day='',calls=0;
  const detailCache=new Map(),detailPending=new Map(),fixtureLinks=new Map();let minuteStart=0,minuteCount=0;
  function reserve(t){
    const today=new Date(t).toISOString().slice(0,10);
    if(today!==day){day=today;calls=0;}
    if(calls>=MAX_DAILY)return false;
    if(t-minuteStart>=60000){minuteStart=t;minuteCount=0;}
    if(minuteCount>=9)return false;
    minuteCount++;calls++;return true;
  }
  async function detail(path,ttl,confirmedTtl=ttl,cacheScope=''){
    if(!key)return null;
    const cacheKey=path+cacheScope;
    const t=now(),hit=detailCache.get(cacheKey);if(hit&&t-hit.at<hit.ttl)return hit.value;
    if(detailPending.has(cacheKey))return detailPending.get(cacheKey);
    if(!reserve(t))return null;
    const work=(async()=>{try{
      const r=await fetcher('https://api.datasportsapi.com/v2/'+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!r.ok)return null;
      const value=await boundedJson(r,8*1024*1024);
      if(detailCache.size>=300)detailCache.delete(detailCache.keys().next().value);
      // An empty provider collection could be a temporary coverage gap; never retain it for hours.
      const cacheTtl=Array.isArray(value.data)&&!value.data.length?Math.min(ttl,60000):mapDataSportsLineups(value.data)?confirmedTtl:ttl;
      detailCache.set(cacheKey,{at:now(),value,ttl:cacheTtl});return value;
    }catch{return null;}})();
    detailPending.set(cacheKey,work);try{return await work}finally{detailPending.delete(cacheKey)}
  }
  const leagues=createDataSportsLeagues({request:detail,err:publicError});
  async function fixtureId(m){
    const t=now(),kickoff=Date.parse(m.utcDate);
    if(!key||!Number.isFinite(kickoff)||kickoff-t>90*60000||t-kickoff>7*86400000||['CANCELLED','POSTPONED','SUSPENDED'].includes(m.status))return null;
    if(key&&/^ds-\d+$/.test(String(m.id))&&Number.isSafeInteger(Number(String(m.id).slice(3))))return Number(String(m.id).slice(3));
    const linkKey=[m.id,m.utcDate,m.home?.name,m.away?.name].join('|');
    let id=fixtureLinks.get(linkKey);
    const match=rows=>matchDataSportsFixture(m,Array.isArray(rows)?rows:[]);
    if(!id&&cache&&t-cache.at<TTL){id=match(cache.rows)?.id;}
    if(!id){
      const date=new Date(kickoff).toISOString().slice(0,10);
      const countries={italy:'IT',england:'EN',spain:'ES',germany:'DE',france:'FR',portugal:'PT',netherlands:'NL',denmark:'DK',scotland:'SC',brazil:'BR',ethiopia:'ET','saudi arabia':'SA','united states':'US',usa:'US'};
      const country=countries[countryName(m.area?.name||m.competition?.area?.name)];
      const path='fixtures/summary?date='+date+'&sport=football'+(country?'&country='+country:'');
      const d=await detail(path,300000);id=match(d?.data)?.id;
      // For international competitions, check a bounded number of additional pages.
      if(!country&&!id){let cursor=d?.meta?.nextCursor;for(let i=0;i<2&&cursor&&!id;i++){const next=await detail(path+'&cursor='+encodeURIComponent(cursor),300000);id=match(next?.data)?.id;cursor=next?.meta?.nextCursor}}
    }
    if(!Number.isSafeInteger(id)||id<=0)return null;
    if(fixtureLinks.size>=500)fixtureLinks.delete(fixtureLinks.keys().next().value);fixtureLinks.set(linkKey,id);
    return id;
  }
  async function lineups(m){
    const id=await fixtureId(m);if(!id)return null;
    const result=await detail('fixtures/'+id+'/lineups',90000,21600000);
    return mapDataSportsLineups(result?.data);
  }
  async function finalRatings(m){
    if(m.status!=='FINISHED')return null;
    const id=await fixtureId(m);
    if(!id)return null;
    const fixture=(await detail('fixtures/'+id,60000,60000,'|final-ratings'))?.data;
    if(fixture?.id!==id||fixture.status?.type!=='finished'||!matchDataSportsFixture(m,[fixture]))return null;
    // A lineup can be cached before kickoff, so final ratings have their own cache.
    const data=(await detail('fixtures/'+id+'/lineups',90000,90000,'|final-ratings'))?.data;
    if(data?.confirmed!==true)return null;
    const entries=[];
    for(const side of ['home','away']){
      const players=Array.isArray(data[side]?.players)?data[side].players:[];
      const team=fixture[side]?.name;
      for(const player of players){
        const p=player?.player;
        if(!Number.isSafeInteger(p?.id)||p.id<=0||!p.name||player.statistics?.minutesPlayed===0)continue;
        entries.push({side,team,name:p.name,providerPlayerId:p.id,photo:p.image||null,shirtNumber:player.jerseyNumber,rating:player.rating});
      }
    }
    const ratings=rankRatings(entries);
    if(!ratings.length)return null;
    return {ratings,capturedAt:new Date(now()).toISOString(),source:'DataSportsAPI'};
  }
  async function events(m){
    if(!m.live&&!['FINISHED','AWARDED','IN_PLAY','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT'].includes(m.status))return [];
    const id=await fixtureId(m);if(!id)return [];
    const result=await detail('fixtures/'+id+'/events',m.live?120000:1800000);
    return mapDataSportsEvents(result?.data,m);
  }
  async function statistics(m){
    if(!m.live&&!['FINISHED','AWARDED','IN_PLAY','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT'].includes(m.status))return null;
    const id=await fixtureId(m);if(!id)return null;
    const result=await detail('fixtures/'+id+'/statistics',m.live?300000:1800000);
    return mapDataSportsStatistics(result?.data);
  }
  async function board(){
    if(!key)return null;
    const t=now();
    if(cache&&t-cache.at<TTL)return cache;
    if(pending)return pending;
    if(t-lastAttempt<TTL)return null;
    if(!reserve(t))return null;
    lastAttempt=t;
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
  return {configured:!!key,leagues,lineups,events,statistics,finalRatings,async enrich(matches){
    if(!key||!matches.some(m=>canRefreshClock(m,now())))return matches;
    const b=await board();
    return b?matches.map(m=>matchLiveClock(m,b.rows,b.at)):matches;
  }};
}
