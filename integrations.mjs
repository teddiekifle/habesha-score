import {createHighlightly} from './highlightly.mjs';
import {validPlayerQuery,sportmonksPlayer,matchSportmonksPlayer,playerHeightCm} from './public/player-directory.js';
import {sportmonksRatings,apiFootballRatings,ratingPhase,retainRatingSnapshot} from './ratings.mjs';
import {chanceCounters,observeChance,CHANCE_POLL} from './public/chance-signal.js';
import {createHash} from 'node:crypto';
import {analyzeMatch,validAnalysisFocus} from './match-insights.mjs';
import {translate} from './public/i18n.js';
import {boundedJson,createWindowLimit,publicError} from './defensive.mjs';
// All optional providers are called server-side, on demand. No credentials leave the server.
const err=(message,status=503)=>publicError(message,status);
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|ac|sc|afc|us|bc|club|football|calcio|de|the|united football club)\b/g,' ').replace(/[^a-z0-9]/g,'');
const aliases=(team)=>[team?.name,team?.shortName,team?.tla].filter(Boolean).map(norm).filter(x=>x.length>=3);
const sameTeam=(a,b)=>aliases(a).some(x=>aliases(b).some(y=>x===y));
export function findFixture(match,fixtures){
  const candidates=fixtures.filter(x=>Math.abs(Date.parse(x.fixture?.date)-Date.parse(match.utcDate))<=2*3600000&&sameTeam(match.home,x.teams?.home)&&sameTeam(match.away,x.teams?.away));
  return candidates.length===1?candidates[0]:null;
}
export function mapRich(f){
  const home=f.teams?.home?.id,away=f.teams?.away?.id;
  const stats=id=>Object.fromEntries((f.statistics?.find(x=>x.team?.id===id)?.statistics||[]).filter(x=>x.value!=null).map(x=>[x.type,x.value]));
  const lineup=id=>f.lineups?.find(x=>x.team?.id===id);
  const players=id=>(lineup(id)?.startXI||[]).map(({player:p})=>({name:p.name,shirtNumber:p.number,position:p.pos,grid:p.grid,photo:p.id?'https://media.api-sports.io/football/players/'+p.id+'.png':null,providerPlayerId:p.id}));
  return {source:'API-Football',lineupSource:'API-Football',ratings:apiFootballRatings(f),fixtureId:f.fixture?.id,venue:f.fixture?.venue?.name??null,referees:f.fixture?.referee?[{name:f.fixture.referee,type:'REFEREE'}]:[],providerMinute:Number.isFinite(f.fixture?.status?.elapsed)?f.fixture.status.elapsed:null,providerExtra:f.fixture?.status?.extra??null,providerPhase:f.fixture?.status?.short??null,statistics:{home:stats(home),away:stats(away)},lineups:{home:players(home),away:players(away)},formations:{home:lineup(home)?.formation,away:lineup(away)?.formation},events:(f.events||[]).map(x=>({minute:x.time?.elapsed,extra:x.time?.extra,team:x.team?.name,player:x.player?.name,type:x.type,detail:x.detail,assist:x.assist?.name})),substitutes:{home:(lineup(home)?.substitutes||[]).map(x=>x.player),away:(lineup(away)?.substitutes||[]).map(x=>x.player)}};
}
export function sportmonksCandidate(f){
  const home=f.participants?.find(t=>t.meta?.location==='home'),away=f.participants?.find(t=>t.meta?.location==='away');
  const date=f.starting_at_timestamp?new Date(f.starting_at_timestamp*1000).toISOString():f.starting_at?.replace(' ','T')+'Z';
  return {fixture:{id:f.id,date},teams:{home,away}};
}
// Keep the acquisition time with the raw fixture, including cache hits.
const sportmonksObservedAt=new WeakMap();
export function mapSportmonks(f){
  const candidate=sportmonksCandidate(f),home=candidate.teams.home?.id,away=candidate.teams.away?.id;
  const stats=id=>Object.fromEntries((f.statistics||[]).filter(x=>x.participant_id===id&&x.data?.value!=null&&x.type?.name).map(x=>[x.type.name,x.data.value]));
  const formation=id=>(f.formations||[]).find(x=>x.participant_id===id)?.formation;
  const players=(id,type)=>(f.lineups||[]).filter(x=>x.team_id===id&&x.type_id===type).sort((a,b)=>(a.formation_position??99)-(b.formation_position??99)).map(x=>({name:x.player_name||x.player?.display_name||x.player?.name,shirtNumber:x.jersey_number,position:x.position?.name,grid:x.formation_field,heightCm:playerHeightCm(x.player?.height),photo:x.player?.image_path,providerPlayerId:x.player_id,number:x.jersey_number,captain:x.captain===true||(x.details||[]).some(d=>d.type_id===40&&[true,1,"1"].includes(d.data?.value))}));
  const period=(f.periods||[]).find(p=>p.ticking===true&&p.ended==null&&p.has_timer!==false&&Number.isInteger(p.minutes));
  const ticking=!!period&&Number.isInteger(period.seconds)&&period.seconds>=0&&period.seconds<60;
  const end=period&&Number.isInteger(period.counts_from)&&Number.isInteger(period.period_length)&&period.period_length>0?period.counts_from+period.period_length:null;
  return {source:'Sportmonks',lineupSource:'Sportmonks',fixtureId:f.id,venue:f.venue?.name??null,providerMinute:period?.minutes??null,providerSeconds:period?.seconds??null,providerPhase:period?String(period.type_id):null,providerTicking:ticking,providerObservedAt:ticking?(sportmonksObservedAt.get(f)??Date.now()):null,providerPeriodEnd:end,statistics:{home:stats(home),away:stats(away)},lineups:{home:players(home,11),away:players(away,11)},formations:{home:formation(home),away:formation(away)},events:(f.events||[]).map(x=>({minute:x.minute,extra:x.extra_minute,team: (f.participants||[]).find(t=>t.id===x.participant_id)?.name,player:x.player_name,type:x.type?.name||'Event',detail:x.info||x.addition||x.type?.name})),substitutes:{home:players(home,12),away:players(away,12)}};
}
const phases={NS:'TIMED',NOT_STARTED:'TIMED',FULL_TIME:'FINISHED',HALF_TIME:'PAUSED',TBD:'SCHEDULED',INPLAY_1ST_HALF:'IN_PLAY',INPLAY_2ND_HALF:'IN_PLAY',INPLAY_ET:'EXTRA_TIME',INPLAY_PENALTIES:'PENALTY_SHOOTOUT',INPLAY:'IN_PLAY',HT:'PAUSED',FT:'FINISHED',AET:'FINISHED',FT_PEN:'FINISHED',PEN:'FINISHED',AWARDED:'AWARDED',POSTPONED:'POSTPONED',PST:'POSTPONED',CANCELLED:'CANCELLED',CANC:'CANCELLED',SUSPENDED:'SUSPENDED',SUSP:'SUSPENDED','1H':'IN_PLAY','2H':'IN_PLAY',ET:'EXTRA_TIME',LIVE:'IN_PLAY'};
const livePhases=new Set(['IN_PLAY','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT']);
export function smLeague(l){return {id:'sm-'+l.id,name:l.name,emblem:l.image_path,area:{name:l.country?.name||'International'},source:'Sportmonks',seasonId:l.currentSeason?.id??l.current_season?.id}}
const smTeam=t=>({id:'sm-'+t.id,name:t.name,shortName:t.name,crest:t.image_path});
export function smMatch(f){const c=sportmonksCandidate(f);if(!c.teams.home||!c.teams.away)return null;const competition=smLeague(f.league||{id:f.league_id,name:'League '+f.league_id});const state=f.state?.developer_name||f.state?.short_name;const status=phases[state]||'UNKNOWN';const score={};for(const s of f.scores||[])if(s.description==='CURRENT'&&['home','away'].includes(s.score?.participant))score[s.score.participant]=s.score.goals;return {...mapSportmonks(f),id:'sm-'+f.id,competition,area:competition.area,home:smTeam(c.teams.home),away:smTeam(c.teams.away),utcDate:c.fixture.date,status,score,halfTime:{},live:livePhases.has(status),minute:null}}
export function afLeague(l){return {id:'af-'+l.league.id,name:l.league.name,emblem:l.league.logo,area:{name:l.country?.name||'International'},source:'API-Football',seasonId:l.seasons?.find(s=>s.current)?.year}}
const afTeam=t=>({id:'af-'+t.id,name:t.name,shortName:t.name,crest:t.logo});
export function afMatch(f){const status=phases[f.fixture?.status?.short]||'UNKNOWN';const competition=afLeague({league:f.league,country:{name:f.league.country},seasons:[{year:f.league.season,current:true}]});return {...mapRich(f),id:'af-'+f.fixture.id,competition,area:competition.area,home:afTeam(f.teams.home),away:afTeam(f.teams.away),utcDate:f.fixture.date,status,score:f.goals||{},halfTime:f.score?.halftime||{},live:livePhases.has(status),minute:f.fixture.status?.elapsed??null}}
export function mergeFeeds(primary,secondary){const out=[...primary];for(const m of secondary){if(m&&!out.some(p=>p.id===m.id||findFixture(p,[{fixture:{date:m.utcDate},teams:{home:m.home,away:m.away}}])))out.push(m)}return out}
function answerText(d){const value=d?.choices?.[0]?.message?.content;if(typeof value==='string')return value.trim();if(Array.isArray(value))return value.filter(x=>x.type==='text'&&typeof x.text==='string').map(x=>x.text).join(' ').trim();return ''}
export function standingsSnapshot(rows=[],asOf=null,lang='en'){
  if(lang==='am'){
    const lines=['## '+translate(lang,'Latest league standings (provider snapshot)')];
    if(!rows.length)return lines.concat(translate(lang,'League standings unavailable.')).join('\n\n');
    lines.push('ይህ ከመረጃ አቅራቢው '+(asOf?'በ '+asOf.slice(0,10)+' UTC':'በተገኘበት ጊዜ')+' የተገኘ የደረጃ ሰንጠረዥ ነው። ከጨዋታው በፊት የነበረ ሰንጠረዥ እንደሆነ አልተረጋገጠም፤ የዚህን ጨዋታ ውጤት ሊያካትት ይችላል።');
    for(const t of rows)lines.push(t.team+'፦ ደረጃ '+(t.position??'–')+'፣ '+(t.points??'–')+' ነጥብ ከ '+(t.played??'–')+' ጨዋታዎች፣ የጎል ልዩነት '+(t.goalDifference??'–')+'።');
    if(rows.length===2&&rows.every(t=>Number.isFinite(t.points))){const [a,b]=[...rows].sort((x,y)=>y.points-x.points);lines.push(a.points===b.points?'በዚህ ሰንጠረዥ ሁለቱም ቡድኖች እኩል ነጥብ አላቸው።':a.team+' ከ '+b.team+' በ '+(a.points-b.points)+' ነጥብ ይበልጣል።')}
    return lines.join('\n\n');
  }
  const lines=['## Latest league standings (provider snapshot)'];
  if(!rows.length)return lines.concat('League standings unavailable.').join('\n\n');
  lines.push('These are the standings returned by the provider'+(asOf?' when retrieved '+asOf.slice(0,10)+' UTC':' at the time of retrieval')+'. They are not a verified pre-kickoff table, and may already include the result of this match.');
  for(const t of rows)lines.push(t.team+': position '+(t.position??'–')+', '+(t.points??'–')+' points from '+(t.played??'–')+' games, goal difference '+(t.goalDifference??'–')+'.');
  if(rows.length===2&&rows.every(t=>Number.isFinite(t.points))){const [a,b]=[...rows].sort((x,y)=>y.points-x.points);lines.push(a.points===b.points?'Both teams have the same number of points in this snapshot.':a.team+' has '+(a.points-b.points)+' more points than '+b.team+' in this snapshot.')}
  return lines.join('\n\n');
}
export function factualReport(f,lang='en'){
  if(lang==='am'){
    const tr=v=>translate(lang,v),score=f.score;
    const lines=['## '+tr('Match overview'),f.home+' ከ '+f.away+' · '+tr(f.competition||'Football'),'ሁኔታ፦ '+tr(String(f.status||'UNKNOWN').replaceAll('_',' '))+(Number.isFinite(score?.home)&&Number.isFinite(score?.away)?' · ውጤት፦ '+score.home+'–'+score.away:' · ውጤት አልቀረበም')+'።'];
    if(Number.isFinite(f.halfTime?.home)&&Number.isFinite(f.halfTime?.away))lines.push('የዕረፍት ውጤት፦ '+f.halfTime.home+'–'+f.halfTime.away+'።');
    if(f.venue)lines.push('ስታዲየም፦ '+f.venue+'።');
    if(f.events?.length||f.goals?.length){lines.push('## '+tr(f.events?.length?'Recorded match events':'Recorded goals'));for(const x of f.events?.length?f.events:f.goals)lines.push([x.minute!=null?x.minute+(x.extra?'+'+x.extra:'')+'′':null,tr(x.type),x.player,x.team,tr(x.detail)].filter(Boolean).join(' · '))}
    lines.push('## '+tr('Recent form'));
    for(const t of f.recentForm||[]){let w=0,d=0,l=0,gf=0,ga=0;const results=[];for(const r of t.results||[]){const home=r.home===t.team;if(!home&&r.away!==t.team)continue;const a=home?r.score?.home:r.score?.away,b=home?r.score?.away:r.score?.home;if(!Number.isFinite(a)||!Number.isFinite(b))continue;gf+=a;ga+=b;if(a>b)w++;else if(a===b)d++;else l++;results.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away)}lines.push(t.team+'፦ '+(results.length?results.length+' ጨዋታዎች፣ '+w+' አሸነፈ፣ '+d+' አቻ፣ '+l+' ተሸነፈ፤ '+gf+' ጎሎች አስቆጠረ፣ '+ga+' ተቆጠረበት። '+results.join('; '):'የቅርብ ውጤቶች አልተገኙም።'))}
    if(!(f.recentForm||[]).length)lines.push('የቅርብ ውጤቶች አልተገኙም።');
    lines.push(standingsSnapshot(f.standings,f.standingsRetrievedAt,lang),'## '+tr('Head-to-head'));
    if(f.headToHead?.length)for(const r of f.headToHead)lines.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away+' ('+String(r.date).slice(0,10)+')።');else lines.push('ቀደምት ግንኙነቶች አልተገኙም።');
    lines.push('## '+tr('What to watch'),f.formations?.home||f.formations?.away?'የቀረቡ አሰላለፎች፦ '+(f.formations?.home||'አልተገኘም')+' ከ '+(f.formations?.away||'አልተገኘም'):'የተረጋገጠ አሰላለፍና የጨዋታ ስልት መረጃ አልተገኘም።','ይህ ሪፖርት የተገኙትን መረጃዎች ብቻ ያጠቃልላል። ያልቀረበ ስታቲስቲክስ ወይም የጨዋታ ስልት አይጨመርም።');
    return lines.join('\n\n');
  }
  const lines=['## Match overview',f.home+' vs '+f.away+' · '+(f.competition||'Football'), 'Status: '+(f.status||'Not reported')+(Number.isFinite(f.score?.home)&&Number.isFinite(f.score?.away)?' · Score: '+f.score.home+'–'+f.score.away:' · Score not reported')+'.'];
  if(Number.isFinite(f.halfTime?.home)&&Number.isFinite(f.halfTime?.away))lines.push('Half-time: '+f.halfTime.home+'–'+f.halfTime.away+'.');
  if(f.venue)lines.push('Venue: '+f.venue+'.');
  if(f.events?.length){lines.push('## Recorded match events');for(const x of f.events)lines.push((x.minute!=null?x.minute+(x.extra?'+'+x.extra:'')+'′ · ':'')+[x.type,x.player,x.team,x.detail].filter(Boolean).join(' · '));}else if(f.goals?.length){lines.push('## Recorded goals');for(const x of f.goals)lines.push([x.minute!=null?x.minute+'′':null,x.player,x.team].filter(Boolean).join(' · '));}
  lines.push('## Recent form');
  for(const t of f.recentForm||[]){let w=0,d=0,l=0,gf=0,ga=0;const results=[];for(const r of t.results||[]){const home=r.home===t.team;if(!home&&r.away!==t.team)continue;const a=home?r.score?.home:r.score?.away,b=home?r.score?.away:r.score?.home;if(!Number.isFinite(a)||!Number.isFinite(b))continue;gf+=a;ga+=b;if(a>b)w++;else if(a===b)d++;else l++;results.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away)}lines.push(t.team+': '+(results.length?w+' wins, '+d+' draws, '+l+' losses in '+results.length+' recorded games; '+gf+' goals for, '+ga+' against. '+results.join('; ')+'.':'Recent results unavailable.'))}
  if(!(f.recentForm||[]).length)lines.push('Recent results unavailable.');
  lines.push(standingsSnapshot(f.standings,f.standingsRetrievedAt));
  lines.push('## Head-to-head');if(f.headToHead?.length)for(const r of f.headToHead)lines.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away+' ('+String(r.date).slice(0,10)+').');else lines.push('Previous meetings unavailable.');
  lines.push('## What to watch');if(f.formations?.home||f.formations?.away)lines.push('Reported formations: '+(f.formations.home||'unavailable')+' vs '+(f.formations.away||'unavailable')+'.');else lines.push('Confirmed formations and tactical information are not available.');lines.push('This report summarizes available provider records; it does not invent tactical conclusions or missing statistics.');
  return lines.join('\n\n');
}
export function createIntegrations({sportsKey,rapidKey,sportmonksKey,highlightlyKey,highlightlyMode='direct',sportsMode='direct',serperKey,routerKey,fetcher=fetch}){
  const cache=new Map(),pending=new Map(),usage=new Map(),deniedUntil=new Map(),minuteLimits=new Map();
  let highlightlyRetryAt=0;
  const useRapid=!!rapidKey||sportsMode==='rapidapi';const activeKey=useRapid?(rapidKey||sportsKey):sportsKey;const configured={sports:!!(sportmonksKey||activeKey||highlightlyKey),highlightly:!!highlightlyKey,sportsMode:highlightlyKey?(sportmonksKey||activeKey?'multi':'highlightly'):sportmonksKey&&activeKey?'multi':sportmonksKey?'sportmonks':useRapid?'rapidapi':'direct',sportmonks:!!sportmonksKey,apiFootball:!!activeKey,news:!!serperKey,ai:!!routerKey};
  function reserve(provider,max){const day=new Date().toISOString().slice(0,10);for(const key of usage.keys())if(!key.endsWith('|'+day))usage.delete(key);const k=provider+'|'+day;const n=usage.get(k)||0;if(n>=max)throw err('Daily '+provider+' request budget reached. Try again tomorrow.',429);usage.set(k,n+1)}
  async function request(provider,key,ttl,max,url,options,optional=false){
    const cacheKey=provider+'|'+key,hit=cache.get(cacheKey);
    if(hit&&Date.now()-hit.at<ttl)return hit.value;
    if(pending.has(cacheKey))return pending.get(cacheKey);
    const highlightly=provider==='Highlightly';
    const stableMetadata=/^(?:leagues(?:[/?]|$)|teams\/\d+$|players\/\d+$)/.test(key);
    const limited=()=>{
      if(stableMetadata&&hit&&Date.now()-hit.at<7*86400000)return hit.value;
      throw Object.assign(err('Highlightly is temporarily rate limited. Please try again later.',429),{
        retryAfter:Math.max(1,Math.ceil((highlightlyRetryAt-Date.now())/1000))
      });
    };
    if(highlightly&&highlightlyRetryAt>Date.now())return limited();
    const job=(async()=>{
      if((deniedUntil.get(provider)||0)>Date.now())throw err(provider+' access temporarily unavailable; check token or subscription.',502);
      if(!minuteLimits.has(provider))minuteLimits.set(provider,createWindowLimit(provider==='API-Football'?10:provider==='OpenRouter'?10:provider==='Serper'?8:20));
      if(pending.size>=12||!minuteLimits.get(provider)())throw err(provider+' temporarily busy. Please retry.',429);
      reserve(provider,max);
      const response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(provider==='OpenRouter'?55000:20000)});
      if(highlightly&&response.status===429){
        const header=response.headers.get('retry-after')?.trim();
        const now=Date.now();
        const delay=header&&/^\d+$/.test(header)?Number(header)*1000:header?Date.parse(header)-now:NaN;
        const fallback=response.headers.get('x-ratelimit-requests-remaining')==='0'?900000:60000;
        const cooldown=Number.isFinite(delay)&&delay>0?Math.min(delay,86400000):fallback;
        highlightlyRetryAt=Math.max(highlightlyRetryAt,now+cooldown);
        return limited();
      }
      if(!optional&&(response.status===401||response.status===403))deniedUntil.set(provider,Date.now()+300000);
      if(!response.ok)throw err(provider+(response.status===401||response.status===403?' rejected access ('+response.status+'). Check provider key, subscription and season access.':' service unavailable ('+response.status+').'),response.status===429?429:502);
      const data=await boundedJson(response,provider==='OpenRouter'?1024*1024:8*1024*1024,highlightly);
      if(data.errors&&(Array.isArray(data.errors)?data.errors.length:Object.keys(data.errors).length))throw err(provider+' returned a coverage, account or quota restriction.',502);
      if(provider==='OpenRouter'&&!answerText(data))throw err('AI model returned no visible text.',502);
      if(cache.size>=500)cache.delete(cache.keys().next().value);
      const at=Date.now();
      if(provider==='Sportmonks'){
        for(const item of Array.isArray(data.data)?data.data:data.data?[data.data]:[])if(item&&typeof item==='object')sportmonksObservedAt.set(item,at);
      }
      cache.set(cacheKey,{at,value:data});
      return data;
    })();
    pending.set(cacheKey,job);
    try{return await job}finally{pending.delete(cacheKey)}
  }
  const sports=(path,ttl)=>{if(!activeKey)throw err('Configure API_FOOTBALL_KEY (direct) or RAPIDAPI_FOOTBALL_KEY (RapidAPI) on Render.');const base=useRapid?'https://api-football-v1.p.rapidapi.com/v3/':'https://v3.football.api-sports.io/';const headers=useRapid?{'x-rapidapi-key':activeKey,'x-rapidapi-host':'api-football-v1.p.rapidapi.com'}:{'x-apisports-key':activeKey};return request('API-Football',path,ttl,80,base+path,{headers})};
  const sm=(path,ttl,optional=false,cacheScope='')=>request('Sportmonks',path+cacheScope,ttl,200,'https://api.sportmonks.com/v3/football/'+path,{headers:{Authorization:sportmonksKey,Accept:'application/json'}},optional);
  const hl=createHighlightly({findFixture,err,request:(path,ttl)=>{
    if(!highlightlyKey)throw err('Highlightly is not configured.');
    const rapid=highlightlyMode==='rapidapi',all=highlightlyMode==='all-sports',base=rapid?'https://football-highlights-api.p.rapidapi.com/':all?'https://sports.highlightly.net/football/':'https://soccer.highlightly.net/';
    const headers={'x-rapidapi-key':highlightlyKey,Accept:'application/json',...(rapid?{'x-rapidapi-host':'football-highlights-api.p.rapidapi.com'}:{})};
    return request('Highlightly',path,ttl,100,base+path,{headers});
  }});
  async function smFetch(path,ttl,maxPages=30){
    const items=[];
    for(let page=1;page<=maxPages;page++){
      let data;
      try{
        data=await sm(path+(path.includes('?')?'&':'?')+'page='+page+'&per_page=50',ttl);
        if(!Array.isArray(data.data))throw err('Sportmonks returned an incomplete page.',502);
      }catch(error){
        if(page===1)throw error;
        return {items,partial:true};
      }
      items.push(...data.data);
      if(!data.pagination?.has_more)return {items,partial:false};
      if(!data.data.length)break;
    }
    return {items,partial:true};
  }
  async function combineProviders(jobs,key){if(!jobs.length)return {[key]:[],partial:false};const results=await Promise.allSettled(jobs);const good=results.filter(r=>r.status==='fulfilled');if(!good.length)throw results[0].reason;return {[key]:good.flatMap(r=>r.value[key]),partial:good.length!==results.length||good.some(r=>r.value.partial)}}
  async function secondaryLeagues(){const jobs=[];if(sportmonksKey)jobs.push(smFetch('leagues?include=country;currentSeason',3600000).then(r=>({competitions:r.items.map(smLeague),partial:r.partial})));if(activeKey)jobs.push(sports('leagues?current=true',3600000).then(r=>({competitions:(r.response||[]).map(afLeague),partial:false})));if(highlightlyKey)jobs.push(hl.leagues());return combineProviders(jobs,'competitions')}
  const chanceStates=new Map();let lastChancePayload=null,lastChanceRows=[];
  async function liveChances(){
    if(!sportmonksKey)return {available:false,rows:[],checkedAt:new Date().toISOString()};
    // Shared in-play feed, one cached request per interval for all viewers.
    const data=await sm('livescores/inplay?include=participants;state;scores;statistics.type&per_page=50',CHANCE_POLL);
    if(data!==lastChancePayload){
      const now=Date.now(),rows=[],seen=new Set();
      for(const f of Array.isArray(data.data)?data.data:data.data?.id?[data.data]:[]){
        const m=smMatch(f);if(!m)continue;seen.add(m.id);
        const match={id:m.id,home:m.home,away:m.away,utcDate:m.utcDate,status:m.status,score:m.score,counts:chanceCounters(f)};
        const state=observeChance(chanceStates.get(m.id),match,now);chanceStates.set(m.id,state);
        rows.push({...match,signals:state.signals});
      }
      for(const id of chanceStates.keys())if(!seen.has(id))chanceStates.delete(id);
      lastChancePayload=data;lastChanceRows=rows;
    }
    const now=Date.now();
    return {available:true,rows:lastChanceRows.map(r=>({...r,signals:r.signals.filter(s=>s.expiresAt>now)})),checkedAt:new Date().toISOString()};
  }
  async function secondaryMatches(date){
    const jobs=[];
    const hoursSinceDateEnd=(Date.now()-Date.parse(date+'T00:00:00Z'))/3600000-24;
    const ttl=hoursSinceDateEnd>4?1800000:60000;
    if(sportmonksKey)jobs.push(['Sportmonks',smFetch('fixtures/date/'+date+'?include=participants;league.country;state;scores;periods',ttl,8)
      .then(({items,partial})=>({matches:items.map(smMatch).filter(Boolean),partial}))]);
    if(activeKey)jobs.push(['API-Football',sports('fixtures?date='+date,Math.max(300000,ttl))
      .then(d=>({matches:(d.response||[]).map(afMatch),partial:!Array.isArray(d.response)}))]);
    if(highlightlyKey)jobs.push(['Highlightly',hl.dateMatches(date)]);
    const results=await Promise.allSettled(jobs.map(([,job])=>job));
    const sources=results.map((result,i)=>({
      provider:jobs[i][0],date,
      status:result.status==='rejected'?'unavailable':result.value.partial?'partial':'complete',
      count:result.status==='fulfilled'?result.value.matches.length:0
    }));
    return {matches:results.flatMap(r=>r.status==='fulfilled'?r.value.matches:[]),partial:sources.some(x=>x.status!=='complete'),sources};
  }
  async function secondaryDetail(id,kind){if(id.startsWith('hl-')&&highlightlyKey)return hl.detail(id.slice(3),kind==='rich'||kind==='preview');if(id.startsWith('sm-')&&sportmonksKey){const include=kind==='summary'?'participants;league.country;state;venue':'participants;league.country;state;scores;statistics.type;lineups.player;lineups.position;lineups.details;formations;events.type;periods;venue&filters=lineupDetailTypes:40';const r=await sm('fixtures/'+id.slice(3)+'?include='+include,60000);if(!r.data)throw err('Fixture not available',404);return smMatch(r.data)}if(id.startsWith('af-')&&activeKey){const r=await sports('fixtures?id='+id.slice(3),300000);if(!r.response?.length)throw err('Fixture not available',404);return afMatch(r.response[0])}throw err('This provider is not configured.')}
  async function secondaryCompetition(id,kind){if(id.startsWith('hl-')&&highlightlyKey)return hl.competition(id,kind);const dir=await secondaryLeagues(),c=dir.competitions.find(x=>x.id===id);if(!c)throw err('League not available in provider subscription.',404);if(!c.seasonId)throw err('Current season unavailable.',404);if(kind==='matches'){if(id.startsWith('sm-')){const d=await smFetch('fixtures/seasons/'+c.seasonId+'?include=participants;league.country;state;scores',300000,10);return {matches:d.items.map(smMatch).filter(Boolean),partial:d.partial}}const d=await sports('fixtures?league='+id.slice(3)+'&season='+c.seasonId,300000);return {matches:(d.response||[]).map(afMatch)}}if(kind==='standings'&&id.startsWith('af-')){const d=await sports('standings?league='+id.slice(3)+'&season='+c.seasonId,60000);return {standings:(d.response?.[0]?.league?.standings||[]).map(rows=>({type:'TOTAL',group:rows[0]?.group,table:rows.map(x=>({position:x.rank,team:afTeam(x.team),points:x.points,playedGames:x.all?.played,won:x.all?.win,draw:x.all?.draw,lost:x.all?.lose,goalDifference:x.goalsDiff,form:x.form?.split('').join(',')}))}))}}
  if(kind==='standings'&&id.startsWith('sm-')){const d=await smFetch('standings/seasons/'+c.seasonId+'?include=participant;details.type',60000,10);const table=d.items.map(x=>{const detail=key=>x.details?.find(y=>y.type?.developer_name===key)?.value;return {position:x.position,team:x.participant?smTeam(x.participant):{id:'sm-'+x.participant_id,name:'Team '+x.participant_id},points:x.points,playedGames:detail('OVERALL_MATCHES_PLAYED'),won:detail('OVERALL_WON'),draw:detail('OVERALL_DRAW'),lost:detail('OVERALL_LOST'),goalDifference:detail('OVERALL_GOAL_DIFFERENCE')}});return {standings:[{type:'TOTAL',table}]}}
  if(kind==='teams'){if(id.startsWith('sm-')){const d=await smFetch('teams/seasons/'+c.seasonId,3600000);return {teams:d.items.map(smTeam)}}const d=await sports('teams?league='+id.slice(3)+'&season='+c.seasonId,3600000);return {teams:(d.response||[]).map(x=>afTeam(x.team))}}
  if(kind==='scorers'&&id.startsWith('af-')){const d=await sports('players/topscorers?league='+id.slice(3)+'&season='+c.seasonId,3600000);return {scorers:(d.response||[]).map(x=>({player:{name:x.player?.name},team:afTeam(x.statistics[0].team),goals:x.statistics[0].goals?.total,assists:x.statistics[0].goals?.assists}))}}
  throw err('This league feature is not available from the connected provider.',404)}
  async function searchPlayers(query){
    const value=validPlayerQuery(query);if(!value)throw err('Enter at least two letters of a player name.',400);
    if(highlightlyKey){
      const jobs=[hl.search(value)];if(sportmonksKey)jobs.push(sm('players/search/'+encodeURIComponent(value)+'?include=nationality;position&per_page=20',3600000,true).then(d=>({players:(Array.isArray(d.data)?d.data:[]).map(sportmonksPlayer).filter(Boolean),available:true,partial:!!d.pagination?.has_more})));
      const r=await Promise.allSettled(jobs),good=r.filter(x=>x.status==='fulfilled');if(!good.length)throw r[0].reason;
      return {players:good.flatMap(x=>x.value.players),available:true,source:'Highlightly',partial:good.length!==r.length||good.some(x=>x.value.partial)};
    }
    if(!sportmonksKey)return {players:[],available:false,source:null};
    const d=await sm('players/search/'+encodeURIComponent(value)+'?include=nationality;position&per_page=20',3600000,true);
    return {players:(Array.isArray(d.data)?d.data:[]).map(sportmonksPlayer).filter(Boolean),available:true,source:'Sportmonks',partial:!!d.pagination?.has_more};
  }
  async function linkedSportmonksPlayer(primary){
    if(!sportmonksKey||!primary?.dateOfBirth)return null;
    const full=validPlayerQuery(primary.name);
    if(!full)return null;
    const queries=[...new Set([full,full.split(' ').at(-1)])].filter(validPlayerQuery);
    for(const query of queries){
      try{
        const d=await sm('players/search/'+encodeURIComponent(query)+'?include=nationality;position&per_page=20',86400000,true);
        const raw=matchSportmonksPlayer(primary,d.data);
        if(raw)return sportmonksPlayer(raw);
      }catch{}
    }
    return null;
  }
  function sportmonksPlayerTeams(raw){
    const today=new Date().toISOString().slice(0,10);
    const active=(Array.isArray(raw.teams)?raw.teams:[]).filter(r=>r.team?.name&&Number.isSafeInteger(r.team.id)&&r.team.id===r.team_id&&
      typeof r.start==='string'&&r.start.slice(0,10)<=today&&(!r.end||r.end.slice(0,10)>=today));
    const distinct=type=>[...new Map(active.filter(r=>r.team.type===type).map(r=>[r.team.id,r])).values()];
    const clubs=distinct('domestic'),countries=distinct('national');
    return {
      currentTeam:clubs.length===1?smTeam(clubs[0].team):null,
      nationalTeam:countries.length===1?smTeam(countries[0].team):null,
      shirtNumber:clubs.length===1?clubs[0].jersey_number??null:null
    };
  }
  async function sportmonksPlayerStats(id){
    if(!sportmonksKey||!/^sm-[1-9]\d*$/.test(id))return null;
    const path='players/'+id.slice(3)+'?include=statistics.details;statistics.team;statistics.season.league&filters=playerStatisticDetailTypes:52,57,79,194,321';
    const {data}=await sm(path,1800000,true);
    if('sm-'+data?.id!==id||!Array.isArray(data.statistics))return null;
    const types={52:'goals',57:'saves',79:'assists',194:'cleanSheets',321:'appearances'};
    const groups={club:[],national:[],other:[]},seen=new Set();
    for(const row of data.statistics){
      if(row.player_id!==data.id||row.team?.id!==row.team_id||row.season?.id!==row.season_id)continue;
      const season=row.season?.name,competition=row.season?.league?.name;
      if(!row.team?.name||!season||!competition)continue;
      const key=row.team_id+'|'+row.season_id;
      if(seen.has(key))continue;
      const statistics={};
      for(const detail of row.details||[]){
        const field=types[detail.type_id],total=detail.value?.total;
        if(field&&Number.isSafeInteger(total)&&total>=0)statistics[field]=total;
      }
      if(!Object.keys(statistics).length)continue;
      seen.add(key);
      const section=row.team.type==='national'?'national':row.team.type==='domestic'?'club':'other';
      groups[section].push({team:smTeam(row.team),season,competition,statistics});
    }
    return {...groups,nationalTeams:[],source:'Sportmonks'};
  }
  async function secondaryPlayer(id){if(id.startsWith('hl-')&&highlightlyKey)return hl.player(id);
    if(id.startsWith('af-')&&activeKey){
      const d=await sports('players/profiles?player='+id.slice(3),86400000);
      const p=d.response?.find(row=>'af-'+row.player?.id===id)?.player;
      if(p?.name)return {id,name:p.name,crest:p.photo,position:p.position,nationality:p.nationality,dateOfBirth:p.birth?.date,heightCm:playerHeightCm(p.height),source:'API-Football'};
    }
    if(!sportmonksKey||!/^sm-\d+$/.test(id))throw err('Player profile unavailable',404);
    let d;
    try{d=await sm('players/'+id.slice(3)+'?include=nationality;position;teams.team',300000,true)}
    catch{d=await sm('players/'+id.slice(3)+'?include=nationality;position',300000,true)}
    const player=sportmonksPlayer(d.data);
    if(!player||player.id!==id)throw err('Player profile unavailable',404);
    return {...player,...sportmonksPlayerTeams(d.data)};
  }
  async function secondaryForm(id,since,before){if(id.startsWith('hl-')&&highlightlyKey)return hl.form(id,since,before);
    let rows=[];
    if(id.startsWith('sm-')&&sportmonksKey){
      const d=await smFetch('fixtures/between/'+since+'/'+before+'/'+id.slice(3)+'?include=participants;league.country;state;scores&order=desc',900000,4);
      rows=d.items.map(smMatch).filter(Boolean);
    }else if(id.startsWith('af-')&&activeKey){
      const year=Number(before.slice(0,4));
      const requests=await Promise.allSettled([year,year-1].map(y=>sports('fixtures?team='+id.slice(3)+'&season='+y+'&from='+since+'&to='+before,900000)));
      const fulfilled=requests.filter(x=>x.status==='fulfilled');if(!fulfilled.length)throw requests[0].reason;
      rows=fulfilled.flatMap(x=>(x.value.response||[]).map(afMatch));
    }else throw err('Team results unavailable from the connected provider.',404);
    return {matches:[...new Map(rows.filter(m=>m.status==='FINISHED'&&Number.isFinite(Date.parse(m.utcDate))&&m.utcDate.slice(0,10)>=since&&m.utcDate.slice(0,10)<=before&&[m.home?.id,m.away?.id].includes(id)&&Number.isInteger(m.score?.home)&&Number.isInteger(m.score?.away)&&m.score.home>=0&&m.score.away>=0).map(m=>[m.id,m])).values()].sort((a,b)=>Date.parse(a.utcDate)-Date.parse(b.utcDate))};
  }
  async function secondaryTeam(id){if(id.startsWith('hl-')&&highlightlyKey)return hl.team(id);if(id.startsWith('sm-')&&sportmonksKey){const d=await sm('teams/'+id.slice(3)+'?include=country;venue',3600000);return {...smTeam(d.data),area:{name:d.data.country?.name},founded:d.data.founded,venue:d.data.venue?.name}}if(id.startsWith('af-')&&activeKey){const d=await sports('teams?id='+id.slice(3),3600000);const x=d.response?.[0];if(x)return {...afTeam(x.team),area:{name:x.team.country},founded:x.team.founded,venue:x.venue?.name}}throw err('Club unavailable.',404)}
  const fixtureLinks=new Map();
  async function smDetails(m,summaryOnly=false){
    const date=new Date(m.utcDate).toISOString().slice(0,10),key=[m.id,m.utcDate,m.home?.name,m.away?.name].join('|');
    let found=fixtureLinks.get(key);
    if(!found){
      const options='include=participants&per_page=50',candidates=[];
      for(let page=1;page<=5;page++){
        const d=await sm('fixtures/date/'+date+'?'+options+'&page='+page,3600000);
        for(const item of d.data||[])candidates.push(sportmonksCandidate(item));
        if(!d.pagination?.has_more)break;
      }
      found=findFixture(m,candidates);
      // The date listing can omit an ongoing fixture. Try the provider's targeted
      // fixture search, accepting only the same two teams and kickoff.
      if(!found){
        const h=m.home?.shortName||m.home?.name,a=m.away?.shortName||m.away?.name;
        const query=h&&a?h+' vs '+a:null;
        if(query&&query.length<=150){
          try{
            const d=await sm('fixtures/search/'+encodeURIComponent(query)+'?include=participants&per_page=50',900000,true);
            const matches=(Array.isArray(d.data)?d.data:[]).map(sportmonksCandidate);
            found=findFixture(m,matches);
          }catch(error){if(error.status===429)throw error}
        }
      }
      if(!found){
        // A successful subscription directory is evidence of available leagues,
        // not proof that any one fixture has rich coverage.
        let directory=null;
        try{directory=await secondaryLeagues()}catch{}
        const league=m.competition?.name,area=m.area?.name||m.competition?.area?.name;
        if(directory&&!directory.partial&&league&&area&&!directory.competitions.some(c=>norm(c.area?.name)===norm(area))){
          throw err('Detailed data for '+league+' ('+area+') is not listed in your connected provider coverage. Scores may still be available.',404);
        }
        throw err('No matching Sportmonks fixture. Check your league and season subscription.',404);
      }
      if(fixtureLinks.size>=500)fixtureLinks.delete(fixtureLinks.keys().next().value);
      fixtureLinks.set(key,found);
    }
    const include=summaryOnly?'participants;venue':'participants;statistics.type;lineups.player;lineups.position;lineups.details;formations;events.type;periods;venue&filters=lineupDetailTypes:40';
    const d=await sm('fixtures/'+found.fixture.id+'?include='+include,m.live?60000:1800000);
    if(!d.data)throw err('Sportmonks match information unavailable.',404);
    // Recheck the returned participants and time before assigning rich data.
    if(!findFixture(m,[sportmonksCandidate(d.data)]))throw err('Sportmonks fixture identity could not be confirmed.',404);
    return mapSportmonks(d.data)
  }
  async function legacyDetails(m,summaryOnly){
    if(sportmonksKey){try{return await smDetails(m,summaryOnly)}catch(error){if(!activeKey)throw error}}
    const date=new Date(m.utcDate).toISOString().slice(0,10);
    const list=await sports('fixtures?date='+date,3600000);
    const f=findFixture(m,list.response||[]);if(!f)throw err('No unambiguous matching fixture in API-Football. Season or league coverage may be restricted.',404);
    const d=await sports('fixtures?id='+f.fixture.id,m.live?300000:3600000);
    if(!d.response?.length)throw err('Detailed match data not available.',404);
    return mapRich(d.response[0]);
  }
  async function details(m,summaryOnly=false){
    let base=null,failure=null;
    if(sportmonksKey||activeKey){try{base=await legacyDetails(m,summaryOnly)}catch(error){failure=error}}
    const missing=!base||!base.lineups?.home?.length||!base.lineups?.away?.length||((m.live||m.status==='FINISHED')&&(!Object.keys(base.statistics?.home||{}).length||!Object.keys(base.statistics?.away||{}).length||!base.events?.length));
    const hasReferee=rows=>rows?.some(row=>row.type==='REFEREE'&&row.name);
    const metadataMissing=(!m.venue&&!base?.venue)||(!hasReferee(m.referees)&&!hasReferee(base?.referees));
    if(highlightlyKey&&(metadataMissing||(!summaryOnly&&missing))){try{
      const other=await hl.details(m,!summaryOnly);
      if(!base){const {id,home,away,competition,area,utcDate,status,live,score,halfTime,...rich}=other;return rich}
      const result={...base};if(other.lineups?.home?.length===11&&other.lineups?.away?.length===11&&(!base.lineups?.home?.length||!base.lineups?.away?.length)){result.lineups=other.lineups;result.formations=other.formations;result.substitutes=other.substitutes;result.lineupSource='Highlightly'}
      if(!Object.keys(base.statistics?.home||{}).length||!Object.keys(base.statistics?.away||{}).length){if(Object.keys(other.statistics?.home||{}).length&&Object.keys(other.statistics?.away||{}).length){result.statistics=other.statistics;result.statisticsSource='Highlightly'}}
      if(!base.events?.length&&other.events?.length){result.events=other.events;result.eventsSource='Highlightly'}
      if(!base.venue&&other.venue)result.venue=other.venue;
      if(!hasReferee(base.referees)&&hasReferee(other.referees))result.referees=other.referees;
      return result;
    }catch(error){failure=error}}
    if(base)return base;throw failure||err('Configure API_FOOTBALL_KEY, SPORTMONKS_API_TOKEN or HIGHLIGHTLY_API_KEY to retrieve enhanced match data.');
  }
  const ratingSnapshots=new Map(),ratingKickoffs=new Map();
  let nextRatingPoll=0,ratingPollDay='',ratingPolls=0;
  function saveRatings(source,fixtureId,ratings,phase,observedAt){
    const key=source+'|'+fixtureId;
    const result=retainRatingSnapshot(ratingSnapshots.get(key),ratings,phase,observedAt);
    ratingSnapshots.set(key,{firstHalf:result.firstHalf,fullTime:result.fullTime});
    if(ratingSnapshots.size>1000)ratingSnapshots.delete(ratingSnapshots.keys().next().value);
    return {...result,source};
  }
  function trackRatingsMatches(matches){
    if(!sportmonksKey)return;
    const now=Date.now();
    for(const [id,time] of ratingKickoffs)if(now-time>85*60000)ratingKickoffs.delete(id);
    for(const match of matches){
      const time=Date.parse(match.utcDate),id=String(match.id);
      if(['FINISHED','AWARDED','CANCELLED','POSTPONED','SUSPENDED'].includes(match.status)){ratingKickoffs.delete(id);continue}
      if(!Number.isFinite(time)||now-time>85*60000||time-now>24*3600000)continue;
      ratingKickoffs.set(id,time);
      if(ratingKickoffs.size>500)ratingKickoffs.delete(ratingKickoffs.keys().next().value);
    }
  }
  async function pollHalftimeRatings(now=Date.now()){
    if(!sportmonksKey||now<nextRatingPoll||![...ratingKickoffs.values()].some(time=>now-time>=35*60000&&now-time<=85*60000))return;
    const day=new Date(now).toISOString().slice(0,10);
    if(day!==ratingPollDay){ratingPollDay=day;ratingPolls=0}
    if(ratingPolls>=60)return;
    ratingPolls++;
    nextRatingPoll=now+120000;
    // All livescores includes matches on their halftime break. Trust the status on the rating response itself.
    try{
      const d=await sm('livescores?include=participants;state;lineups.player;lineups.details&filters=lineupDetailTypes:118&per_page=50',90000,true);
      const capturedAt=new Date().toISOString();
      for(const raw of Array.isArray(d.data)?d.data:[]){
        if(!Number.isSafeInteger(raw.id)||raw.id<=0||ratingPhase(raw.state?.developer_name||raw.state?.short_name)!=='halftime')continue;
        const ratings=sportmonksRatings(raw);
        if(!ratings.length)continue;
        saveRatings('Sportmonks',raw.id,ratings,'halftime',capturedAt);
      }
    }catch{}
  }
  async function playerRatings(m){
    if(!m.live&&!['FINISHED','AWARDED'].includes(m.status))return {ratings:[],source:null,phase:'unknown',firstHalf:null,fullTime:null};
    let rich=m.source&&m.fixtureId?m:null;
    if(!rich){try{rich=await legacyDetails(m)}catch{}}
    let ratings=[],phase='unknown';
    if(rich?.source==='API-Football'){ratings=rich.ratings||[];phase=ratingPhase(rich.providerPhase)}
    else if(rich?.source==='Sportmonks'&&Number.isSafeInteger(Number(rich.fixtureId))){
      // Isolate optional coverage from the regular score/lineup feed.
      try{const result=await sm('fixtures/'+Number(rich.fixtureId)+'?include=participants;state;lineups.player;lineups.details',m.live?60000:90000,true,m.status==='FINISHED'?'|final-ratings':'');
      if(result.data?.id===Number(rich.fixtureId)){
        ratings=sportmonksRatings(result.data);
        phase=ratingPhase(result.data.state?.developer_name||result.data.state?.short_name);
      }}catch{}
    }
    if((!ratings.length||(m.status==='FINISHED'&&phase!=='fulltime'))&&highlightlyKey){
      try{
        const r=await hl.ratings(m),alternatePhase=ratingPhase(r.match.providerPhase);
        if(r.ratings.length&&(m.status!=='FINISHED'||alternatePhase==='fulltime')){
          const saved=rich&&ratingSnapshots.get(rich.source+'|'+rich.fixtureId);
          const merged=saveRatings(r.match.source,r.match.fixtureId,r.ratings,alternatePhase);
          if(!merged.firstHalf&&saved?.firstHalf)merged.firstHalf={...saved.firstHalf,source:rich.source};
          return merged;
        }
      }catch{}
    }
    if(!rich||!ratings.length||(m.status==='FINISHED'&&phase!=='fulltime')){
      const saved=rich&&ratingSnapshots.get(rich.source+'|'+rich.fixtureId);
      return {ratings:[],source:saved?rich.source:null,phase:m.status==='FINISHED'?'fulltime':'unknown',
        firstHalf:saved?.firstHalf||null,fullTime:saved?.fullTime||null,
        coverageWarning:'No actual player ratings supplied by the connected providers.'};
    }
    return saveRatings(rich.source,rich.fixtureId,ratings,phase);
  }
  async function news(query='football news'){
    if(!serperKey)throw err('Add SERPER_API_KEY on Render to enable news.');
    const d=await request('Serper',query,1800000,20,'https://google.serper.dev/news',{method:'POST',headers:{'X-API-KEY':serperKey,'Content-Type':'application/json'},body:JSON.stringify({q:query,num:12,hl:'en'})});
    return {articles:(d.news||[]).filter(x=>typeof x.link==='string'&&/^https?:\/\//i.test(x.link)).map(x=>({title:x.title,link:x.link,snippet:x.snippet,source:x.source,date:x.date,imageUrl:x.imageUrl}))};
  }
  async function preview(m,lang,context={},options={}){
    const focus=validAnalysisFocus(options.focus);
    const facts={competition:m.competition?.name,home:m.home?.name,away:m.away?.name,kickoff:m.utcDate,status:m.status,score:m.score,halfTime:m.halfTime,venue:m.venue,matchday:m.matchday,minute:m.minute,goals:(m.goals||[]).slice(0,20).map(g=>({minute:g.minute,player:g.scorer?.name,team:g.team?.name})),...context};
    const insights=analyzeMatch(facts,lang,focus);
    const coverage={recentForm:(context.recentForm||[]).some(x=>x.results?.length),headToHead:!!context.headToHead?.length,standings:!!context.standings?.length,statistics:!!(context.statistics?.home&&context.statistics?.away&&Object.keys(context.statistics.home).length&&Object.keys(context.statistics.away).length),events:!!context.events?.length||!!m.goals?.length,venue:!!(context.venue||m.venue)};
    const result=(text,source,extra={})=>({text,source,coverage,insights,focus,generatedAt:new Date().toISOString(),...extra});
    const fallback=()=>result(factualReport(facts,lang),translate(lang,'Data-based report (AI unavailable)'),{fallback:true,note:translate(lang,'The AI provider returned no usable analysis. This report uses available match records instead.')});
    if(!routerKey)return fallback();
    const {standings,standingsRetrievedAt,...modelFacts}=facts;
    const officialTable=standingsSnapshot(standings,standingsRetrievedAt,lang);
    const evidenceHash=createHash('sha256').update(JSON.stringify(modelFacts)).digest('hex').slice(0,20);
    const base='report-v8|'+m.id+'|'+lang+'|'+focus+'|'+evidenceHash;
    if(options.refresh){cache.delete('OpenRouter|'+base+'|full');cache.delete('OpenRouter|'+base+'|retry')}
    const emphasis={story:'Tell the match story: first-half versus second-half score changes, recorded goal sequence, and whether the result reflects available performance indicators.',tactics:'Prioritize possession versus shot volume, shots on target, expected goals when reported, and formations. Explain tradeoffs and compare the two teams.',form:'Compare the pre-match form and prior meetings against the observed result. Separate historical evidence from this match.',moments:'Prioritize recorded changes in the score and key events; discuss possible turning points only when time, score and event evidence support them.'}[focus];
    const prompt='You are a professional football match analyst writing in '+(lang==='am'?'Amharic':'English')+'. Explain what the match looked like from the available evidence, not a scoreboard recap. '+emphasis+' Begin with a short analytical thesis, then develop 3–5 sections with specific comparisons and their implications. Where supported, discuss the attacking threat versus control, shot accuracy/chance quality, score progression, and what the result does or does not reveal about performance. Use the calculated observations provided as evidence. For upcoming fixtures, give a preview instead of implying play has happened; for live matches, label conclusions provisional. Aim for 350–500 words only if the evidence supports this; avoid padding. Separate measured observations from interpretations. Do not claim to have watched footage or infer pressing, defensive shape, substitutions, shifts in momentum, injuries, individual quality, or tactical intent without evidence. Higher possession is time on the ball, NOT territorial dominance, tempo control, pressing or final-third occupation. Corners count restarts and do not prove set-piece goals or chance quality. Assist counts do not prove cohesive combination play. Do not infer substitution impact, discipline impact or game-management intent from timing alone. Do not calculate new aggregates or streaks; use only the verified calculated observations, including the exact sample sizes. Missing statistics do not mean zero. Do not discuss league table positions, points, points gaps, remaining fixtures or hypothetical changes to standings; a separately calculated snapshot is appended. Never invent missing statistics, facts or quotes. Do not provide betting advice. Output only the report with descriptive headings.';
    const payload={...modelFacts,analystObservations:insights};
    const safeReport=d=>{const resultText=answerText(d);if(lang==='en'&&/\b(?:territorial dominance|dictated the tempo|occupied the final third|dominated territory|controlled the tempo)\b/i.test(resultText)&&!/(?:not|cannot|does not) (?:prove|establish|confirm|demonstrate) territorial dominance/i.test(resultText))return fallback();if(lang==='am'&&!/[\u1200-\u137f]/u.test(resultText))return fallback();if(lang!=='am'&&/(?:\d+\s*(?:points?|pts|fixtures remaining|games remaining)|(?:points?|pts)\s+(?:lead|gap)|(?:top|second|third)\s+(?:of the table|place)|pre[- ]kickoff\s+standings)/i.test(resultText))return fallback();return result(resultText+'\n\n'+officialTable,translate(lang,'AI-generated match report'))};
    const call=(suffix,p,tokens)=>request('OpenRouter',base+suffix,900000,25,'https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+routerKey,'Content-Type':'application/json','X-Title':'Habesha Score'},body:JSON.stringify({model:'openrouter/free',max_tokens:tokens,temperature:0.3,reasoning:{effort:'none'},messages:[{role:'system',content:p},{role:'user',content:JSON.stringify(payload)}]})});
    try{const d=await call('|full',prompt,3000);return safeReport(d)}catch(first){
      if(first.message==='AI model returned no visible text.'){try{const d=await call('|retry',prompt+' Return final prose, not reasoning. Make comparisons and explain implications instead of repeating fixture information.',2200);return safeReport(d)}catch{}}
      return fallback();
    }
  }
  function invalidateCompetition(id){if(id.startsWith('sm-')){for(const k of cache.keys())if(k.startsWith('Sportmonks|standings/seasons/')||k.startsWith('Sportmonks|fixtures/seasons/'))cache.delete(k)}else if(id.startsWith('af-')){for(const k of cache.keys())if(k.startsWith('API-Football|standings?league='+id.slice(3)+'&')||k.startsWith('API-Football|fixtures?league='+id.slice(3)+'&'))cache.delete(k)}}
  return {configured,details,playerRatings,trackRatingsMatches,pollHalftimeRatings,searchPlayers,linkedSportmonksPlayer,sportmonksPlayerStats,secondaryPlayer,news,preview,liveChances,secondaryLeagues,secondaryMatches,secondaryDetail,secondaryCompetition,secondaryTeam,secondaryForm,secondaryH2h:hl.h2h,invalidateCompetition};
}
