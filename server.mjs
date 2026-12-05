import {personName,playerHeightCm,validPlayerQuery} from './public/player-directory.js';
import http from 'node:http';
import {sortFixtures} from './public/fixture-order.js';
import {applyClubFacts} from './club-facts.mjs';
import {boundedJson,createWindowLimit,publicError} from './defensive.mjs';
import {createIntegrations,mergeFeeds} from './integrations.mjs';
import {createLiveClockFeed} from './live-clock-feed.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./public/', import.meta.url);
const appRelease=(await readFile(new URL('sw.js',root),'utf8')).match(/const CACHE='([^']+)'/)?.[1];
if(!appRelease)throw new Error('App release identifier missing');
const live = new Set(['IN_PLAY','PAUSED','LIVE','EXTRA_TIME','PENALTY_SHOOTOUT']);
export function validDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
}
export function competitionDisplay(competition,area){
  if(!competition)return competition;
  const country=competition.area?.name||area?.name;
  const name=personName(competition.name);
  const isLaLiga=competition.code==='PD'||(country==='Spain'&&['primeradivision','laliga','laligaeasports'].includes(name));
  return isLaLiga?{...competition,name:'La Liga'}:competition;
}
function displayCompetitions(data){
  if(!data||typeof data!=='object')return data;
  if(data.competition)data={...data,competition:competitionDisplay(data.competition,data.area)};
  if(Array.isArray(data.matches))data={...data,matches:data.matches.map(m=>m.competition?{...m,competition:competitionDisplay(m.competition,m.area)}:m)};
  if(Array.isArray(data.runningCompetitions))data={...data,runningCompetitions:data.runningCompetitions.map(c=>competitionDisplay(c))};
  return data;
}
export function normalize(m) {
  return {id:m.id,competition:m.competition,area:m.area,utcDate:m.utcDate,status:m.status,minute:m.minute??null,home:m.homeTeam,away:m.awayTeam,score:m.score?.fullTime??{},halfTime:m.score?.halfTime??{},goals:m.goals??[],lineups:{home:m.homeTeam?.lineup??[],away:m.awayTeam?.lineup??[]},venue:m.venue??null,matchday:m.matchday??null,lastUpdated:m.lastUpdated??null,referees:m.referees??[],bookings:m.bookings??[],substitutions:m.substitutions??[],formations:{home:m.homeTeam?.formation,away:m.awayTeam?.formation},statistics:{home:m.homeTeam?.statistics,away:m.awayTeam?.statistics},live:live.has(m.status)};
}
export function leagueForm(standings,matches){
  const results=new Map(),seen=new Set();
  for(const m of [...matches].sort((a,b)=>String(a.utcDate).localeCompare(String(b.utcDate)))){
    if(m.status!=='FINISHED'||!m.utcDate||seen.has(String(m.id)))continue;
    const h=m.homeTeam?.id,a=m.awayTeam?.id,hs=m.score?.fullTime?.home,as=m.score?.fullTime?.away;
    if(!h||!a||!Number.isFinite(hs)||!Number.isFinite(as))continue;
    if(m.id!=null)seen.add(String(m.id));
    for(const [id,outcome] of [[h,hs===as?'D':hs>as?'W':'L'],[a,hs===as?'D':as>hs?'W':'L']]){
      const items=results.get(id)||[];items.push({outcome,date:m.utcDate,opponent:id===h?m.awayTeam?.name:m.homeTeam?.name,score:hs+'–'+as});results.set(id,items);
    }
  }
  return {...standings,standings:(standings.standings||[]).map(group=>({...group,table:(group.table||[]).map(row=>{const recent=(results.get(row.team?.id)||[]).slice(-5);return recent.length?{...row,form:recent.map(x=>x.outcome).join(','),recentForm:recent}:row})}))};
}
const terminal=new Set(['FINISHED','AWARDED','CANCELLED','POSTPONED','SUSPENDED']);
const scheduled=new Set(['TIMED','SCHEDULED']);
export function reconcileMatch(base,fresh){
  if(!fresh||fresh.id!==base.id)return base;
  const a=Date.parse(base.lastUpdated||''),b=Date.parse(fresh.lastUpdated||'');
  if(Number.isFinite(a)&&Number.isFinite(b)&&b<a)return base;
  if((terminal.has(base.status)||live.has(base.status))&&scheduled.has(fresh.status)&&!(Number.isFinite(a)&&Number.isFinite(b)&&b>a))return base;
  return {...base,...fresh,score:fresh.score??base.score};
}
export function matchCategory(m,now=Date.now()){
  const kickoff=Date.parse(m.utcDate),updated=Date.parse(m.lastUpdated||'');
  if(['FINISHED','AWARDED'].includes(m.status))return 'finished';
  if(terminal.has(m.status))return 'other';
  if(scheduled.has(m.status))return Number.isFinite(kickoff)&&kickoff>now?'upcoming':'pending';
  if(live.has(m.status)){
    if(Number.isFinite(kickoff)&&now-kickoff>3*3600000&&(!Number.isFinite(updated)||now-updated>90*60000))return 'pending';
    return 'live';
  }
  return 'other';
}
export function createServer({token=process.env.FOOTBALL_DATA_TOKEN,fetcher=fetch,sportsKey=process.env.API_FOOTBALL_KEY,rapidKey=process.env.RAPIDAPI_FOOTBALL_KEY,sportmonksKey=process.env.SPORTMONKS_API_TOKEN,sportsMode=process.env.API_FOOTBALL_PROVIDER,serperKey=process.env.SERPER_API_KEY,routerKey=process.env.OPENROUTER_API_KEY,clockKey=process.env.DATASPORTS_API_KEY,highlightlyKey=process.env.HIGHLIGHTLY_API_KEY||process.env.HIGHLIGHTLY_KEY||process.env.HIGHLITLY_API_KEY||process.env.HIGHLITLY_KEY||process.env.HIGHLIGHTLY_TOKEN||process.env.HIGHLIGHTLY||process.env.highlightly,highlightlyMode=process.env.HIGHLIGHTLY_PROVIDER}={}) {
  const extras=createIntegrations({sportsKey,rapidKey,sportmonksKey,sportsMode,serperKey,routerKey,highlightlyKey,highlightlyMode,fetcher});
  const clockFeed=createLiveClockFeed({key:clockKey,fetcher});
  const observed=new Map(),cache=new Map(),pending=new Map(),completed=new Map(),dailyFixtureSnapshots=new Map();let lastSweep=0;
  function recordCompleted(m){
    if(m.status!=='FINISHED'||!m.competition?.id||Date.now()-Date.parse(m.utcDate)>7*86400000)return;
    const score=m.score?.fullTime??m.score;
    if(!Number.isFinite(score?.home)||!Number.isFinite(score?.away))return;
    const key=String(m.id),old=completed.get(key),signature=JSON.stringify([score.home,score.away,m.utcDate]);
    if(old?.signature===signature)return;
    const raw=m.homeTeam?m:{...m,homeTeam:m.home,awayTeam:m.away,score:{fullTime:score}};
    completed.set(key,{signature,raw});
    if(completed.size>2000)completed.delete(completed.keys().next().value);
    for(const id of [m.competition.id,m.competition.code].filter(Boolean)){
      for(const k of cache.keys())if(k.startsWith('/competitions/'+id+'/standings|')||k.startsWith('/competitions/'+id+'/matches?'))cache.delete(k);
      extras.invalidateCompetition?.(String(id));
    }
  }
  function withObservedForm(data,fixtures,id){
    const keys=new Set([String(id),String(data.competition?.id),String(data.competition?.code)]);
    const records=new Map(fixtures.map(m=>[String(m.id),m]));const start=Date.parse(data.season?.startDate||''),end=Date.parse(data.season?.endDate||'');
    for(const {raw} of completed.values())if((keys.has(String(raw.competition?.id))||keys.has(String(raw.competition?.code)))&&(!Number.isFinite(start)||Date.parse(raw.utcDate)>=start)&&(!Number.isFinite(end)||Date.parse(raw.utcDate)<end+86400000)){const old=records.get(String(raw.id));records.set(String(raw.id),old?reconcileMatch(old,raw):raw)}
    const rows=[...records.values()],out=leagueForm(data,rows);
    const counts=new Map();for(const m of rows)if(m.status==='FINISHED'&&Number.isFinite(m.score?.fullTime?.home)&&Number.isFinite(m.score?.fullTime?.away))for(const t of [m.homeTeam,m.awayTeam])if(t?.id!=null)counts.set(String(t.id),(counts.get(String(t.id))||0)+1);
    // Never add points to an official table without knowing which fixtures it already includes.
    const waiting=(out.standings||[]).filter(g=>g.type==='TOTAL').some(g=>(g.table||[]).some(t=>Number.isFinite(t.playedGames)&&(counts.get(String(t.team?.id))||0)>t.playedGames));
    return {...out,formUpdatedAt:new Date().toISOString(),standingsPending:waiting};
  }
  const providerLimit=createWindowLimit(10);const expensiveLimit=createWindowLimit(12);let expensiveInFlight=0;
  async function provider(path,ttl,unfold=false) {
    if(!token) throw publicError('Live data is not configured. Add FOOTBALL_DATA_TOKEN on the server.',503);
    const key=path+'|'+unfold, hit=cache.get(key);
    if(hit && Date.now()-hit.time<ttl) return hit.value;
    if(pending.has(key)) return pending.get(key);
    if(pending.size>=8||!providerLimit())throw publicError('Sports feed temporarily busy. Please retry shortly.',429);
    const work=(async()=>{
      const resp=await fetcher('https://api.football-data.org/v4'+path,{headers:{'X-Auth-Token':token,...(unfold?{'X-Unfold-Lineups':'true','X-Unfold-Goals':'true','X-Unfold-Bookings':'true','X-Unfold-Subs':'true'}:{})},redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!resp.ok) throw publicError(resp.status===429?'Sports provider rate limit reached. Try again shortly.':resp.status===403?'This competition or feature is not included in the provider plan.':'Sports provider is temporarily unavailable.',resp.status===429?429:502);
      const value=await boundedJson(resp);
      if(cache.size>=200) cache.delete(cache.keys().next().value);
      cache.set(key,{time:Date.now(),value}); return value;
    })();
    pending.set(key,work); try{return await work}finally{pending.delete(key)}
  }
  const secondaryFormFor=(id,since,date)=>id.startsWith('ds-')?clockFeed.leagues.form(id,since,date):extras.secondaryForm(id,since,date);
  const leagueCatalog=new Map(),leagueProviderPreferences=new Map();let directoryPending=null;
  const leagueKey=c=>{let area=String(c.area?.name||'').toLowerCase(),name=String(c.name||'').toLowerCase();if(['usa','united states of america'].includes(area))area='united states';if(area==='ethiopia'&&/^(ethiopian )?premier league$/.test(name))name='premier league';if(area==='saudi arabia'&&/^(saudi )?(pro(f(essional)?)?\.? )?league$/.test(name))name='pro league';if(area==='united states'&&/^(mls|major league soccer)$/.test(name))name='mls';return [area,name].map(x=>x.replace(/[^a-z0-9]/g,'')).join('|')};
  async function getLeagueDirectory(){
    if(directoryPending)return directoryPending;
    directoryPending=(async()=>{
      const jobs=[provider('/competitions',3600000).then(d=>({competitions:d.competitions||[],partial:false})),extras.secondaryLeagues()];
      if(clockFeed.configured)jobs.push(clockFeed.leagues.competitionDirectory());
      const results=await Promise.allSettled(jobs),all=results.filter(x=>x.status==='fulfilled').flatMap(x=>x.value.competitions||[]);
      const groups=new Map();for(const entry of all){const c=competitionDisplay(entry);if(!c?.id||!c.name)continue;leagueCatalog.set(String(c.id),c);const k=leagueKey(c),g=groups.get(k)||[];if(!g.some(x=>String(x.id)===String(c.id)))g.push(c);groups.set(k,g)}
      const competitions=[...groups.values()].map(g=>{const c=g[0];return {...c,alternativeIds:g.slice(1).map(x=>String(x.id))}});
      return {competitions,coverageWarning:results.some(x=>x.status==='rejected'||x.value.partial)?'Some additional league directories are unavailable; check provider access and coverage.':null};
    })();try{return await directoryPending}finally{directoryPending=null}
  }
  const getSecondaryCompetition=(id,kind)=>id.startsWith('ds-')?clockFeed.leagues.competition(id,kind):extras.secondaryCompetition(id,kind);
  const resultAvailable=(d,kind)=>kind==='standings'?(d?.standings||[]).some(g=>g.table?.length):kind==='matches'?!!d?.matches?.length:kind==='teams'?!!d?.teams?.length:!!d?.scorers?.length;
  async function secondaryCompetitionFor(id,kind,allowFallback=true){
    let original=null,failure=null;
    const preferenceKey=id+'|'+kind,pref=allowFallback&&leagueProviderPreferences.get(preferenceKey);
    if(pref&&Date.now()-pref.at<900000){try{const d=await getSecondaryCompetition(pref.id,kind);if(resultAvailable(d,kind))return {...d,providerLeagueId:pref.id,providerSource:leagueCatalog.get(pref.id)?.source||'Alternate provider'}}catch{}leagueProviderPreferences.delete(preferenceKey)}
    try{original=await getSecondaryCompetition(id,kind);if(resultAvailable(original,kind)||!allowFallback)return {...original,providerLeagueId:id}}catch(error){failure=error;if(!allowFallback)throw error}
    // Preserve provider identities even for leagues shown once in the UI.
    if(!leagueCatalog.has(id))await getLeagueDirectory();
    const c=leagueCatalog.get(id);
    const alternatives=c?[...leagueCatalog.values()].filter(x=>String(x.id)!==id&&/^(?:sm|af|hl|ds)-\d+$/.test(String(x.id))&&leagueKey(x)===leagueKey(c)):[];
    // If the catalog was partial or populated before the alternate was available, re-read it.
    if(c&&!alternatives.length){await getLeagueDirectory();alternatives.push(...[...leagueCatalog.values()].filter(x=>String(x.id)!==id&&/^(?:sm|af|hl|ds)-\d+$/.test(String(x.id))&&leagueKey(x)===leagueKey(c)))}
    for(const alt of alternatives.slice(0,3)){try{const data=await getSecondaryCompetition(String(alt.id),kind);if(resultAvailable(data,kind)){if(leagueProviderPreferences.size>=500)leagueProviderPreferences.delete(leagueProviderPreferences.keys().next().value);leagueProviderPreferences.set(preferenceKey,{id:String(alt.id),at:Date.now()});return {...data,providerLeagueId:String(alt.id),providerSource:alt.source||null}}}catch{}}
    if(original)return {...original,providerLeagueId:id,coverageWarning:'No records were returned by the connected providers for this competition.'};
    throw publicError(kind==='standings'?'League standings are temporarily unavailable from the connected providers.':'League data is temporarily unavailable from the connected providers.',failure?.status===429?429:502);
  }
  // Cross-provider club IDs are only linked after a unique same-league match.
  const clubNameKey=n=>String(n||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+(?:a?fc|cf)$/,'').replace(/[^a-z0-9]/g,'');
  const clubAreaKey=n=>String(n||'').toLowerCase().replace(/[^a-z]/g,'').replace(/^(usa|unitedstatesofamerica)$/,'unitedstates');
  const clubLinks=new Map();
  // Both Saudi Pro League rosters independently identify these clubs; validated live on 2026-11-30.
  const verifiedClubLinks=new Map([
    [2495916,48558,'Al-Hilal Saudi','Al-Hilal'],
    [2496767,199769,'Al-Qadisiyah','Al-Qadsiah'],
    [2501873,112244,'Al-Nassr','Al-Nassr'],
    [2493363,231366,'Al-Ahli Saudi','Al-Ahli'],
    [2501022,81685,'Al-Ittihad FC','Al-Ittihad'],
    [8947347,199768,'NEOM SC','Neom SC'],
    [2497618,225105,'Al-Ettifaq','Al-Ettifaq'],
    [2502724,32969,'Al Shabab','Al-Shabab'],
    [22754822,231368,'Al Diriyah','Diriyah'],
    [2492512,224377,'Al Khaleej Saihat','Al-Khaleej'],
    [8943943,231369,'Al Kholood','Al-Kholood'],
    [8945645,225106,'Al Riyadh','Al-Riyadh'],
    [2506128,195275,'Al-Fayha FC','Al-Fayha'],
    [2494214,199767,'Al-Faisaly','Al Faisaly'],
    [2506979,219557,'Al-Hazem','Al-Hazem'],
    [2495065,230145,'Al-Fateh SC','Al-Fateh'],
    [2499320,224423,'Al Taawoun FC','Al-Taawoun'],
    [2512085,224376,'Abha','Abha']
  ].map(([hl,ds,name,alternateName])=>['hl-'+hl,{id:'ds-'+ds,name,alternateName,area:'Saudi Arabia'}]));
  async function secondaryStandingsWithForm(data,leagueId){
    const table=(data.standings||[]).filter(group=>group.type==='TOTAL').flatMap(group=>group.table||[]);
    const required=row=>Math.min(5,Number.isInteger(row.playedGames)?row.playedGames:5);
    const formCount=row=>row.recentForm?.length||String(row.form||'').split(/[, ]+/).filter(x=>['W','D','L'].includes(x)).length;
    const needsForm=out=>(out.standings||[]).filter(group=>group.type==='TOTAL').flatMap(group=>group.table||[]).filter(row=>formCount(row)<required(row));
    const asResults=matches=>matches.map(match=>({...match,homeTeam:match.home,awayTeam:match.away,score:{fullTime:match.score}}));
    let fixtures=[];
    // DataSports supplies paged recent results, avoiding a trip through upcoming pages.
    if(!leagueId.startsWith('ds-')){
      try{fixtures=asResults((await secondaryCompetitionFor(leagueId,'matches',false)).matches||[])}catch{}
    }
    let out=withObservedForm(data,fixtures,leagueId);
    const dataSportsId=leagueId.startsWith('ds-')?leagueId:leagueId==='hl-262041'?'ds-195250':null;
    if(dataSportsId&&clockFeed.configured&&needsForm(out).length){
      const toTableId=new Map();
      for(const row of table){
        const tableId=row.team?.id;
        const alt=leagueId===dataSportsId?tableId:verifiedClubLinks.get(tableId)?.id;
        if(alt&&tableId)toTableId.set(alt,tableId);
      }
      const counts=new Map(table.map(row=>[row.team?.id,required(row)]));
      const requests=new Map([...toTableId].map(([alternate,id])=>[alternate,counts.get(id)]));
      if(requests.size){
        try{
          const matches=await clockFeed.leagues.recentLeagueResults(dataSportsId,requests);
          const mapped=matches.filter(m=>toTableId.has(m.home.id)&&toTableId.has(m.away.id)).map(m=>({
            ...m,home:{...m.home,id:toTableId.get(m.home.id)},away:{...m.away,id:toTableId.get(m.away.id)}
          }));
          // Keep the first feed's match when the same home and away sides played around the same kickoff.
          const known=[...fixtures,...[...completed.values()].map(x=>x.raw).filter(m=>m.competition?.id===leagueId)].filter(m=>m.status==='FINISHED');
          const distinct=asResults(mapped).filter(m=>!known.some(x=>x.homeTeam?.id===m.homeTeam.id&&x.awayTeam?.id===m.awayTeam.id&&Math.abs(Date.parse(x.utcDate)-Date.parse(m.utcDate))<=120*60000));
          if(distinct.length)out=withObservedForm(data,[...fixtures,...distinct],leagueId);
        }catch{}
      }
    }
    if(needsForm(out).length)out.formCoverageWarning='Some clubs have incomplete recent league results.';
    return out;
  }
  async function secondaryClubProfile(id){
    if(id.startsWith('ds-')){
      try{return applyClubFacts(await clockFeed.leagues.team(id))}
      catch(error){
        if(id!=='ds-112244')throw error;
        return applyClubFacts({id,name:'Al-Nassr',shortName:'Al-Nassr',area:{name:'Saudi Arabia'},
          coverageWarning:'Some club details may be unavailable while the providers recover.'});
      }
    }
    const verified=verifiedClubLinks.get(id);
    let original;
    try{original=await extras.secondaryTeam(id)}catch(error){
      if(error.status!==429||!verified)throw error;
      const alternate=clockFeed.configured?await clockFeed.leagues.team(verified.id).catch(()=>null):null;
      if(alternate?.id===verified.id&&clubNameKey(alternate.name)===clubNameKey(verified.alternateName)&&clubAreaKey(alternate.area?.name)===clubAreaKey(verified.area)){
        return applyClubFacts({...alternate,id,name:verified.name,profileSource:'DataSportsAPI',linkedTeamId:verified.id});
      }
      return applyClubFacts({id,name:verified.name,shortName:verified.name,area:{name:verified.area},
        coverageWarning:id==='hl-2501873'?'Some club details may be unavailable while the providers recover.':'Only basic club information is available while the providers recover.'});
    }
    const basic=applyClubFacts(original);
    if(!id.startsWith('hl-')||!clockFeed.configured)return basic;
    const name=clubNameKey(original.name);
    if(!name)return basic;
    const cached=clubLinks.get(id);
    let candidates=[];
    if(verified&&clubNameKey(verified.name)===name)candidates.push(verified);
    if(cached&&Date.now()-cached.at<86400000)candidates.push(cached);
    const check=async c=>{
      try{const profile=await clockFeed.leagues.team(c.id);
        if(profile.id!==c.id||clubNameKey(profile.name)!==(c.alternateName?clubNameKey(c.alternateName):name)||!clubAreaKey(c.area)||clubAreaKey(profile.area?.name)!==clubAreaKey(c.area))return null;
        if(clubLinks.size>=1000)clubLinks.delete(clubLinks.keys().next().value);
        clubLinks.set(id,{...c,at:Date.now()});
        return applyClubFacts({...original,...profile,id:original.id,name:original.name,shortName:original.shortName,crest:original.crest||profile.crest,source:original.source,profileSource:'DataSportsAPI',linkedTeamId:profile.id});
      }catch{return null}
    };
    for(const c of candidates){const t=await check(c);if(t)return t}
    if(verified&&clubNameKey(verified.name)===name)return {...basic,area:basic.area||{name:verified.area},
      coverageWarning:basic.clubFactsSources?'Some club details may be unavailable while the providers recover.':'Only basic club information is available while the providers recover.'};
    const leagues=original.runningCompetitions||[];
    if(!leagues.length)return basic;
    if(![...leagueCatalog.keys()].some(k=>k.startsWith('ds-')))await getLeagueDirectory();
    for(const l of leagues.slice(0,4)){
      const area=l.area?.name;if(!area||/^(international|world|europe|asia|africa)$/i.test(area))continue;
      const alternatives=[...leagueCatalog.values()].filter(c=>String(c.id).startsWith('ds-')&&leagueKey(c)===leagueKey(l));
      if(alternatives.length!==1)continue;
      try{
        const data=await clockFeed.leagues.competition(alternatives[0].id,'teams');
        const matches=(data.teams||[]).filter(t=>clubNameKey(t.name)===name);
        if(matches.length!==1)continue;
        const t=await check({id:matches[0].id,area});if(t)return t;
      }catch{}
    }
    return basic;
  }
  async function secondaryRecentContext(m){
    const before=Date.parse(m.utcDate);if(!Number.isFinite(before))return {recentForm:[]};
    const date=new Date(before).toISOString().slice(0,10),since=new Date(before-90*86400000).toISOString().slice(0,10);
    const teams=[m.home,m.away];
    const settled=await Promise.allSettled(teams.map(t=>secondaryFormFor(t.id,since,date)));
    return {recentForm:teams.map((t,i)=>({team:t?.name,results:settled[i].status==='fulfilled'?settled[i].value.matches.filter(x=>Date.parse(x.utcDate)<before).slice(-5).map(x=>({date:x.utcDate,home:x.home?.name,away:x.away?.name,score:x.score})):[]}))};
  }
  async function matchRatings(match){
    const primary=await extras.playerRatings(match);
    if(primary.fullTime||match.status!=='FINISHED')return primary;
    const fullTime=await clockFeed.finalRatings(match);
    if(!fullTime)return primary;
    return {source:fullTime.source,phase:'fulltime',ratings:fullTime.ratings,observedAt:fullTime.capturedAt,fullTime,
      firstHalf:primary.firstHalf?{...primary.firstHalf,source:primary.firstHalf.source||primary.source}:null};
  }
  async function summaryMetadata(m){
    const hasReferee=match=>match.referees?.some(row=>row.type==='REFEREE'&&row.name);
    if(m.venue&&hasReferee(m))return {venue:m.venue,referees:m.referees};
    const details=await extras.details(m,true).catch(()=>({}));
    return {venue:m.venue||details.venue||null,referees:hasReferee(m)?m.referees:details.referees||[]};
  }
  async function fillProviderDetails(m,rich,view='all'){
    const jobs=[];
    const sides=['home','away'];
    const needsLineups=sides.some(side=>(rich.lineups?.[side]?.length??0)<11);
    const needsCaptain=view==='lineups'&&sides.some(side=>!rich.lineups?.[side]?.some(p=>p.captain));
    if((view==='all'||view==='lineups')&&(needsLineups||needsCaptain)){
      jobs.push(clockFeed.lineups(m).then(alternate=>{
        if(!alternate)return {};
        if(needsLineups)return alternate;
        const lineups={...rich.lineups};
        let changed=false;
        for(const side of sides){
          if(lineups[side].some(p=>p.captain))continue;
          const captains=alternate.lineups[side].filter(p=>p.captain);
          if(captains.length!==1)continue;
          const names=new Set(alternate.lineups[side].map(p=>personName(p.name)));
          if(names.size!==11||lineups[side].length!==11||new Set(lineups[side].map(p=>personName(p.name))).size!==11||lineups[side].some(p=>!names.has(personName(p.name))))continue;
          const captain=personName(captains[0].name);
          lineups[side]=lineups[side].map(p=>personName(p.name)===captain?{...p,captain:true}:p);
          changed=true;
        }
        return changed?{lineups}:{};
      }));
    }
    if((view==='all'||view==='events')&&!rich.events?.length&&!rich.goals?.length)jobs.push(clockFeed.events(m).then(events=>events.length?{events,eventsSource:'DataSportsAPI'}:{}));
    if((view==='all'||view==='stats')&&(!Object.keys(rich.statistics?.home||{}).length||!Object.keys(rich.statistics?.away||{}).length))jobs.push(clockFeed.statistics(m).then(statistics=>statistics?{statistics,statisticsSource:'DataSportsAPI'}:{}));
    const settled=await Promise.allSettled(jobs);let added=false;
    for(const r of settled)if(r.status==='fulfilled'&&Object.keys(r.value).length){rich={...rich,...r.value};added=true}
    // Each tab separately identifies missing data; avoid a misleading blanket coverage warning.
    return added?{...rich,coverageWarning:null}:rich;
  }
  async function analysisContext(m){
    const before=Date.parse(m.utcDate);if(!Number.isFinite(before))return {};
    const date=new Date(before).toISOString().slice(0,10),since=new Date(before-90*86400000).toISOString().slice(0,10);
    const compact=x=>({date:x.utcDate,home:x.homeTeam?.name,away:x.awayTeam?.name,score:x.score?.fullTime});
    const prior=rows=>(rows||[]).filter(x=>x.status==='FINISHED'&&Date.parse(x.utcDate)<before&&Number.isFinite(x.score?.fullTime?.home)&&Number.isFinite(x.score?.fullTime?.away)).sort((a,b)=>Date.parse(a.utcDate)-Date.parse(b.utcDate)).slice(-5).map(compact);
    const tasks=[...([m.home,m.away].map(t=>t?.id?provider('/teams/'+t.id+'/matches?status=FINISHED&dateFrom='+since+'&dateTo='+date+'&limit=100',900000):Promise.resolve({matches:[]}))),provider('/matches/'+m.id+'/head2head?limit=10',300000),m.competition?.id?provider('/competitions/'+m.competition.id+'/standings',300000):Promise.resolve({standings:[]}),extras.configured.sports?extras.details(m):Promise.resolve({})];
    const results=await Promise.allSettled(tasks),data=i=>results[i].status==='fulfilled'?results[i].value:{};
    const recentForm=[m.home,m.away].map((t,i)=>({team:t?.name,results:prior(data(i).matches)}));
    const headToHead=prior(data(2).matches);
    const standings=(data(3).standings||[]).filter(g=>g.type==='TOTAL').flatMap(g=>g.table||[]).filter(t=>[m.home?.id,m.away?.id].includes(t.team?.id)).map(t=>({team:t.team?.name,position:t.position,played:t.playedGames,points:t.points,goalDifference:t.goalDifference}));
    const rich=data(4),stats=rich.statistics?.home&&Object.keys(rich.statistics.home).length&&rich.statistics?.away&&Object.keys(rich.statistics.away).length?rich.statistics:m.statistics;
    const events=(rich.events||[]).filter(x=>x.type||x.player).slice(0,60);
    const formations={home:rich.formations?.home||m.formations?.home,away:rich.formations?.away||m.formations?.away};
    const venue=rich.venue||m.venue;
    return {recentForm,headToHead,standings,standingsRetrievedAt:new Date().toISOString(),...(venue?{venue}:{}),...(events.length?{events}:{}),...(stats?.home&&stats?.away&&Object.keys(stats.home).length&&Object.keys(stats.away).length?{statistics:stats}:{}),formations,...(rich.source?{detailSource:rich.source}:{})};
  }
  const budgets=new Map();
  const securityHeaders={'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Content-Security-Policy':"default-src 'self'; img-src 'self' https: data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"};
  const server=http.createServer({requestTimeout:90000,headersTimeout:10000,maxHeaderSize:16384},async(req,res)=>{
    for(const [key,val] of Object.entries(securityHeaders))res.setHeader(key,val);
    const json=(status,data)=>{if(res.headersSent)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(displayCompetitions(data)))};
    try{
      if(!req.url||req.url.length>2048)return json(414,{error:'Request URL too long'});
      const u=new URL(req.url,'http://localhost');
      if(req.method!=='GET'){res.setHeader('Allow','GET');return json(405,{error:'Method not allowed'})}
      if(u.pathname.startsWith('/api/')&&req.headers['sec-fetch-site']==='cross-site')return json(403,{error:'Cross-site API requests are not supported.'});
      if(u.pathname.startsWith('/api/')&&u.pathname!=='/api/status'){
        const now=Date.now(),ip=req.socket.remoteAddress||'unknown';const costly=/\/(preview|news)$/.test(u.pathname);
        const key=ip+'|'+(costly?'costly':'normal'),limit=costly?12:180;let b=budgets.get(key);
        if(!b||now-b.start>=60000){b={start:now,count:0};budgets.set(key,b)}
        if(b.count>=limit){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((b.start+60000-now)/1000))));return json(429,{error:'Too many requests. Please wait a moment.'})}
        if(costly){if(expensiveInFlight>=4||!expensiveLimit()){res.setHeader('Retry-After','60');return json(429,{error:'Report or news service temporarily busy.'})}expensiveInFlight++;let released=false;const release=()=>{if(!released){released=true;expensiveInFlight=Math.max(0,expensiveInFlight-1)}};res.once('finish',release);res.once('close',release)}
        b.count++;
        if(budgets.size>1000)for(const [k,v] of budgets)if(now-v.start>=60000)budgets.delete(k);
        if(budgets.size>2000)budgets.delete(budgets.keys().next().value);
      }
      if(u.pathname==='/api/status') return json(200,{configured:!!token,provider:'football-data.org',integrations:{...extras.configured,dataSportsClock:clockFeed.configured}});
      if(u.pathname==='/api/live-chances'){
        try{return json(200,await extras.liveChances())}catch{return json(200,{available:false,rows:[],checkedAt:new Date().toISOString()})}
      }
      if(u.pathname==='/api/matches'){
        const date=u.searchParams.get('date');
        if(!validDate(date)) return json(400,{error:'Invalid date'});
        // Addis Ababa day overlaps the preceding UTC day.
        const prev=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
        const next=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
        const details=[
          extras.configured.sports?extras.secondaryMatches(prev):Promise.resolve(null),
          extras.configured.sports?extras.secondaryMatches(date):Promise.resolve(null),
          clockFeed.configured&&Math.abs(Date.parse(date)-Date.now())<8*86400000?clockFeed.leagues.dayMatches(date):Promise.resolve(null)
        ];
        const additional=Promise.allSettled(details);
        let data={},primaryError=null;
        try{data=await provider('/matches?dateFrom='+prev+'&dateTo='+next,60000)}
        catch(error){primaryError=error}
        const local=x=>Number.isFinite(Date.parse(x))?new Date(Date.parse(x)+10800000).toISOString().slice(0,10):null;
        const now=Date.now();
        let rows=(data.matches??[]).filter(m=>m.utcDate&&local(m.utcDate)===date).map(m=>reconcileMatch(m,observed.get(m.id)));
        const active=rows.filter(m=>Number.isInteger(m.id)&&!terminal.has(m.status)&&Date.parse(m.utcDate)<=now);
        // The range feed may lag behind match-specific resources. Batch IDs first, then verify a bounded rotation of unresolved fixtures.
        if(active.length){
          for(let i=0;i<Math.min(active.length,100);i+=25){
            try{const ids=active.slice(i,i+25).map(m=>m.id).sort((a,b)=>a-b).join(',');const batch=await provider('/matches?ids='+ids,60000);
              for(const m of batch.matches??[]){const base=rows.find(x=>x.id===m.id);if(base)observed.set(m.id,{...reconcileMatch(base,m),_checked:observed.get(m.id)?._checked??0});}
            }catch{}
          }
          rows=rows.map(m=>reconcileMatch(m,observed.get(m.id)));
          if(now-lastSweep>=60000){lastSweep=now;
            const due=rows.filter(m=>active.some(x=>x.id===m.id)&&!terminal.has(m.status)).sort((a,b)=>(observed.get(a.id)?._checked??0)-(observed.get(b.id)?._checked??0)).slice(0,3);
            await Promise.allSettled(due.map(async m=>{try{const d=await provider('/matches/'+m.id,60000);observed.set(m.id,{...reconcileMatch(m,d),_checked:now})}catch{observed.set(m.id,{...m,_checked:now})}}));
          }
          rows=rows.map(m=>reconcileMatch(m,observed.get(m.id)));
        }
        if(observed.size>1000)for(const key of observed.keys()){observed.delete(key);if(observed.size<=800)break}
        const primary=rows.map(m=>({...normalize(m),category:matchCategory(m,now)}));
        const results=await additional;
        const feeds=results.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
        const secondary=feeds.flatMap(feed=>feed.matches).filter(m=>local(m.utcDate)===date).map(m=>({...m,category:matchCategory(m,now)}));
        if(primaryError&&!secondary.length)throw primaryError;
        const fixtureCoverage=[{provider:'football-data.org',date,status:primaryError?'unavailable':'complete',count:primary.length},...feeds.flatMap(feed=>feed.sources||[])];
        const partial=primaryError||results.some(r=>r.status==='rejected')||feeds.some(feed=>feed.partial);
        const coverageWarning=partial?'Some fixture feeds are incomplete. Available matches are shown.':null;
        const uniqueSecondary=[...new Map(secondary.map(m=>[m.id,m])).values()];
        const matches=sortFixtures(await clockFeed.enrich(mergeFeeds(primary,uniqueSecondary)));
        extras.trackRatingsMatches(matches);
        for(const match of matches)recordCompleted(match);
        if(matches.length){
          dailyFixtureSnapshots.delete(date);
          dailyFixtureSnapshots.set(date,{at:now,matches});
          if(dailyFixtureSnapshots.size>8)dailyFixtureSnapshots.delete(dailyFixtureSnapshots.keys().next().value);
        }
        return json(200,{matches,pendingCount:matches.filter(m=>m.category==='pending').length,coverageWarning,fixtureCoverage,updatedAt:new Date().toISOString()});
      }
      const secondaryMatch=u.pathname.match(/^\/api\/matches\/((?:sm|af|hl|ds)-\d+)(?:\/(rich|preview|news|head2head|ratings))?$/);
      if(secondaryMatch){const [_,id,kind]=secondaryMatch,view=u.searchParams.get('view')||'all';
        const m=id.startsWith('ds-')?await clockFeed.leagues.match(id):await extras.secondaryDetail(id,kind==='rich'&&view==='summary'?'summary':kind);
        if(m&&kind==='rich'&&view==='summary')return json(200,await summaryMetadata(m));
        if(!m)return json(404,{error:'Match not available'});extras.trackRatingsMatches([m]);recordCompleted(m);if(kind==='ratings'){try{return json(200,await matchRatings(m))}catch(error){return json(200,{ratings:[],source:null,coverageWarning:error.safePublicMessage?error.message:'Player ratings temporarily unavailable.'})}}if(kind==='news')return json(200,await extras.news(m.home.name+' '+m.away.name+' football news'));if(kind==='preview')return json(200,await extras.preview(m,u.searchParams.get('lang')==='am'?'am':'en',{venue:m.venue,events:m.events,statistics:m.statistics,formations:m.formations,...await secondaryRecentContext(m)},{focus:u.searchParams.get('focus'),refresh:u.searchParams.get('refresh')==='1'}));if(kind==='head2head')return id.startsWith('hl-')?json(200,await extras.secondaryH2h(m)):json(404,{error:'Head-to-head not available for this secondary provider fixture.'});if(kind==='rich'){const enriched=await fillProviderDetails(m,m,u.searchParams.get('view')||'all');return json(200,(await clockFeed.enrich([{...enriched,category:matchCategory(enriched),periodClock:null,clockSource:null}]))[0])}return json(200,(await clockFeed.enrich([{...m,category:matchCategory(m),periodClock:null,clockSource:null}]))[0])}
      const secondaryStandings=u.pathname.match(/^\/api\/standings\/((?:sm|af|hl|ds)-\d+)$/);
      if(secondaryStandings){
        const id=secondaryStandings[1],data=await secondaryCompetitionFor(id,'standings');
        return json(200,await secondaryStandingsWithForm(data,data.providerLeagueId||id));
      }
      const secondaryComp=u.pathname.match(/^\/api\/competitions\/((?:sm|af|hl|ds)-\d+)\/(matches|scorers|teams)$/);
      if(secondaryComp)return json(200,await secondaryCompetitionFor(secondaryComp[1],secondaryComp[2]));
      const detail=u.pathname.match(/^\/api\/matches\/(\d+)$/);
      if(detail){const data=await provider('/matches/'+detail[1],60000,true);const prev=observed.get(data.id);const m=prev?reconcileMatch(prev,data):data;extras.trackRatingsMatches([m]);recordCompleted(m);observed.set(m.id,m);if(observed.size>1000)observed.delete(observed.keys().next().value);return json(200,(await clockFeed.enrich([{...normalize(m),category:matchCategory(m),providerMinute:null,providerSeconds:null,providerExtra:null,providerPhase:null,periodClock:null,clockSource:null}]))[0])}
      const rich=u.pathname.match(/^\/api\/matches\/(\d+)\/(rich|preview|news|ratings)$/);
      if(rich){const raw=await provider('/matches/'+rich[1],60000,true);const m=normalize(observed.has(raw.id)?reconcileMatch(raw,observed.get(raw.id)):raw);if(rich[2]==='ratings'){try{return json(200,await matchRatings(m))}catch(error){return json(200,{ratings:[],source:null,coverageWarning:error.safePublicMessage?error.message:'Player ratings temporarily unavailable.'})}}
      if(rich[2]==='rich'){
        const view=u.searchParams.get('view')||'all';
        if(view==='summary')return json(200,await summaryMetadata(m));
        let rich;try{rich=await extras.details(m)}
        catch(error){rich={source:'football-data.org',coverageWarning:error.safePublicMessage?error.message:'Enhanced match information temporarily unavailable.',lineups:m.lineups,statistics:m.statistics,formations:m.formations,venue:m.venue,goals:m.goals,bookings:m.bookings,substitutions:m.substitutions}}
        return json(200,await fillProviderDetails(m,rich,view));
      }if(rich[2]==='preview'){const context=await analysisContext(m);return json(200,await extras.preview(m,u.searchParams.get('lang')==='am'?'am':'en',context,{focus:u.searchParams.get('focus'),refresh:u.searchParams.get('refresh')==='1'}));}return json(200,await extras.news((m.home?.name||'')+' '+(m.away?.name||'')+' football news'));}
      if(u.pathname==='/api/news')return json(200,await extras.news());
      const standings=u.pathname.match(/^\/api\/standings\/(\d+|[A-Z0-9]{2,5})$/);
      if(standings){
        const data=await provider('/competitions/'+standings[1]+'/standings',60000);
        try{
          const season=data.season?.startDate;
          const today=new Date().toISOString().slice(0,10);
          const from=validDate(season)?season:new Date(Date.parse(today)-180*86400000).toISOString().slice(0,10);
          const until=validDate(data.season?.endDate)&&data.season.endDate<today?data.season.endDate:today;
          if(from>until)return json(200,data);
          const fixtures=await provider('/competitions/'+standings[1]+'/matches?status=FINISHED&dateFrom='+from+'&dateTo='+until,60000);
          return json(200,withObservedForm(data,fixtures.matches??[],standings[1]));
        }catch{return json(200,data)}
      }
      const h2h=u.pathname.match(/^\/api\/matches\/(\d+)\/head2head$/);
      if(h2h){const d=await provider('/matches/'+h2h[1]+'/head2head?limit=10',300000);return json(200,{matches:(d.matches??[]).map(normalize),aggregates:d.aggregates??null});}
      if(u.pathname==='/api/competitions')return json(200,await getLeagueDirectory());
      const comp=u.pathname.match(/^\/api\/competitions\/(\d+|[A-Z0-9]{2,5})\/(matches|scorers|teams)$/);
      if(comp){
        const [,id,kind]=comp;
        const today=Date.now();
        const dateAt=days=>new Date(today+(days*24+3)*3600000).toISOString().slice(0,10);
        const range=kind==='matches'?'?dateFrom='+dateAt(-14)+'&dateTo='+dateAt(15):kind==='scorers'?'?limit=20':'';
        const path='/competitions/'+id+'/'+kind+range;
        try{
          const result=await provider(path,300000);
          return json(200,kind==='matches'?{matches:(result.matches??[]).map(normalize)}:result);
        }catch(error){
          if(kind!=='matches')throw error;
          const now=Date.now(),seen=new Map();
          const prior=cache.get(path+'|false');
          if(prior&&now-prior.time<900000){
            for(const row of prior.value.matches||[])if(!live.has(row.status)||now-prior.time<120000)seen.set(String(row.id),normalize(row));
          }
          for(const {at,matches} of dailyFixtureSnapshots.values()){
            if(now-at>=900000)continue;
            for(const match of matches){
              if(![String(match.competition?.id),match.competition?.code].includes(id))continue;
              if(live.has(match.status)&&now-at>=120000)continue;
              seen.set(String(match.id),match);
            }
          }
          if(!seen.size)throw error;
          return json(200,{matches:sortFixtures([...seen.values()]),coverageWarning:'Showing available fixtures while the league schedule feed is unavailable.'});
        }
      }
      const form=u.pathname.match(/^\/api\/teams\/(\d+)\/form$/);
      if(form){const date=u.searchParams.get('before');if(!validDate(date))return json(400,{error:'Invalid date'});const since=new Date(Date.parse(date)-90*86400000).toISOString().slice(0,10);const d=await provider('/teams/'+form[1]+'/matches?status=FINISHED&dateFrom='+since+'&dateTo='+date+'&limit=100',900000);return json(200,{matches:(d.matches??[]).filter(m=>m.status==='FINISHED'&&m.utcDate&&m.score?.fullTime?.home!=null&&m.score?.fullTime?.away!=null).sort((a,b)=>a.utcDate.localeCompare(b.utcDate)).map(normalize)});}
      const secondaryForm=u.pathname.match(/^\/api\/teams\/((?:sm|af|hl|ds)-\d+)\/form$/);
      if(secondaryForm){const date=u.searchParams.get('before');if(!validDate(date))return json(400,{error:'Invalid date'});const since=new Date(Date.parse(date)-90*86400000).toISOString().slice(0,10);return json(200,await secondaryFormFor(secondaryForm[1],since,date))}
      const secondaryTeam=u.pathname.match(/^\/api\/teams\/((?:sm|af|hl|ds)-\d+)$/);
      if(secondaryTeam){const id=secondaryTeam[1];return json(200,await secondaryClubProfile(id))}
      const dsTeamFeature=u.pathname.match(/^\/api\/teams\/((?:ds|hl)-\d+)\/(squad|matches)$/);
      if(dsTeamFeature){
        const [,id,kind]=dsTeamFeature,linked=id.startsWith('ds-')?id:(await secondaryClubProfile(id)).linkedTeamId;
        if(!linked)return json(200,{[kind]:[],coverageWarning:'This club feature is not supplied by the connected providers.'});
        return json(200,kind==='squad'?await clockFeed.leagues.squad(linked):await clockFeed.leagues.teamMatches(linked));
      }
      const team=u.pathname.match(/^\/api\/teams\/(\d+)(?:\/(matches))?$/);
      if(team){
        if(!team[2])return json(200,applyClubFacts(await provider('/teams/'+team[1],300000)));
        // A bare limit can return the last scheduled matches of a season, skipping the current week.
        const now=Date.now(),dateFrom=new Date(now-45*86400000).toISOString().slice(0,10),dateTo=new Date(now+46*86400000).toISOString().slice(0,10);
        const d=await provider('/teams/'+team[1]+'/matches?dateFrom='+dateFrom+'&dateTo='+dateTo+'&limit=100',60000);
        const matches=sortFixtures((d.matches??[]).map(normalize).filter(m=>Number.isFinite(Date.parse(m.utcDate))&&m.utcDate.slice(0,10)>=dateFrom&&m.utcDate.slice(0,10)<dateTo));
        return json(200,{matches,dateFrom,dateTo});
      }
      if(u.pathname==='/api/players/search'){
        const query=validPlayerQuery(u.searchParams.get('q'));if(!query)return json(400,{error:'Enter at least two letters of a player name.'});
        try{return json(200,await extras.searchPlayers(query))}catch{return json(200,{players:[],available:false,source:null})}
      }
      const playerRoute=u.pathname.match(/^\/api\/players\/((?:(?:sm|hl|ds|af)-)?[1-9]\d*)(?:\/(statistics))?$/);
      if(playerRoute){
        const [,id,view]=playerRoute;
        const primaryId=/^\d+$/.test(id);
        const loadProfile=()=>id.startsWith('ds-')?clockFeed.leagues.player(id):primaryId?provider('/persons/'+id,300000):extras.secondaryPlayer(id);
        const profile=await loadProfile();
        const sportmonksLink=()=>id.startsWith('sm-')?Promise.resolve(profile):extras.linkedSportmonksPlayer(profile);
        if(view){
          const linked=id.startsWith('ds-')?profile:clockFeed.configured?await clockFeed.leagues.linkedPlayer(profile):null;
          const official=linked?await clockFeed.leagues.playerStats(linked):null;
          const hasStats=stats=>stats&&(stats.club?.length||stats.national?.length||stats.other?.length);
          if(hasStats(official)&&official.club.length&&official.national.length)return json(200,official);
          const alternative=await sportmonksLink().then(p=>p?extras.sportmonksPlayerStats(p.id):null).catch(()=>null);
          if(hasStats(official)){
            if(hasStats(alternative)){
              const combined={...official};
              for(const section of ['club','national','other'])if(!combined[section].length)combined[section]=alternative[section];
              if(combined.club!==official.club||combined.national!==official.national||combined.other!==official.other)combined.source='DataSportsAPI · Sportmonks';
              return json(200,combined);
            }
            return json(200,official);
          }
          if(hasStats(alternative))return json(200,{...alternative,nationalTeams:official?.nationalTeams||[]});
          return json(200,official||{club:[],national:[],other:[],nationalTeams:[],coverageWarning:'Player statistics unavailable from the connected providers.'});
        }
        if(!primaryId)return json(200,profile);
        const linked=await sportmonksLink();
        const more=linked?await extras.secondaryPlayer(linked.id).catch(()=>linked):null;
        const team=profile.currentTeam;
        const isCountry=team?.type==='national'||(personName(team?.name)&&personName(team.name)===personName(profile.nationality));
        const crest=profile.crest||more?.crest;
        return json(200,{...profile,crest,heightCm:playerHeightCm(profile.heightCm??profile.height)??more?.heightCm??null,
          ...(crest&&!profile.crest?{portraitSource:'Sportmonks'}:{}),
          currentTeam:more?.currentTeam||(isCountry?null:team),nationalTeam:more?.nationalTeam||(isCountry?team:null),
          shirtNumber:more?.shirtNumber??(isCountry?null:profile.shirtNumber)});
      }
      const files={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.js':'app.js','/match-clock.js':'match-clock.js','/wall-clock.js':'wall-clock.js','/fixture-order.js':'fixture-order.js','/i18n.js':'i18n.js','/chance-signal.js':'chance-signal.js','/table.js':'table.js','/player-ratings.js':'player-ratings.js','/player-directory.js':'player-directory.js','/club-colors.js':'club-colors.js','/icon.svg':'icon.svg','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js'};
      const file=Object.hasOwn(files,u.pathname)?files[u.pathname]:null; if(!file)return json(404,{error:'Not found'});
      const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
      const bytes=await readFile(new URL(file,root));
      res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'X-Habesha-App':'1','X-Habesha-Release':appRelease,'Cache-Control':file==='sw.js'?'no-store':'no-cache','Content-Length':bytes.length});
      res.end(bytes);
    }catch(e){
      if(!res.headersSent&&e.status===429&&Number.isSafeInteger(e.retryAfter)&&e.retryAfter>0)res.setHeader('Retry-After',String(e.retryAfter));
      json(e.safePublicMessage&&[400,403,404,429,502,503].includes(e.status)?e.status:502,{error:e.safePublicMessage?e.message:'Unable to load sports data. Please retry.'})}
  });
  if(extras.configured.sportmonks){
    let timer;
    server.on('listening',()=>{timer=setInterval(()=>{void extras.pollHalftimeRatings()},45000);timer.unref()});
    server.on('close',()=>clearInterval(timer));
  }
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)) createServer().listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Habesha Score running'));
