import {playerHeightCm} from './public/player-directory.js';

// Highlightly adapter: provider-scoped IDs, strict fixture identity, quota-aware shared requests.
const int=n=>Number.isSafeInteger(n)&&n>0;
const list=x=>Array.isArray(x)?x:Array.isArray(x?.data)?x.data:[];
const one=x=>Array.isArray(x)?x.length===1?x[0]:null:Array.isArray(x?.data)?x.data.length===1?x.data[0]:null:x?.data||x;
const statuses={'Not started':'TIMED','To be announced':'SCHEDULED','First half':'IN_PLAY','Second half':'IN_PLAY','In progress':'IN_PLAY','Half time':'PAUSED','Break time':'PAUSED','Extra time':'EXTRA_TIME','Penalties':'PENALTY_SHOOTOUT','Finished':'FINISHED','Finished after penalties':'FINISHED','Finished after extra time':'FINISHED','Awarded':'AWARDED','Postponed':'POSTPONED','Cancelled':'CANCELLED','Suspended':'SUSPENDED','Interrupted':'SUSPENDED','Abandoned':'SUSPENDED'};
const live=new Set(['IN_PLAY','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT']);
const phases={'First half':'1H','Second half':'2H','In progress':'LIVE','Half time':'HT','Extra time':'ET','Penalties':'P','Finished':'FT','Finished after penalties':'FT','Finished after extra time':'FT'};
const goodName=n=>typeof n==='string'&&n.trim();
export const hlTeam=t=>int(t?.id)&&goodName(t.name)?{id:'hl-'+t.id,name:t.name,shortName:t.name,crest:t.logo||null,source:'Highlightly'}:null;
export function hlLeague(l,country){
 const area=country||l?.country||{};
 const years=(l?.seasons||[]).map(x=>x.season).filter(Number.isInteger);
 const currentYear=new Date().getUTCFullYear(),eligible=years.filter(y=>y<=currentYear);const season=Number.isInteger(l?.season)?l.season:eligible.length?Math.max(...eligible):null;
 return int(l?.id)&&goodName(l.name)?{id:'hl-'+l.id,name:l.name,emblem:l.logo||null,area:{name:area.name||'International'},source:'Highlightly',seasonId:season}:null;
}
function score(s){const a=String(s??'').match(/^\s*(\d{1,2})\s*[-:–]\s*(\d{1,2})\s*$/);return a?{home:Number(a[1]),away:Number(a[2])}:{}}
export function hlMatch(f){
 const home=hlTeam(f?.homeTeam),away=hlTeam(f?.awayTeam),competition=hlLeague(f?.league,f?.country);
 if(!int(f?.id)||!home||!away||!competition||!Number.isFinite(Date.parse(f.date)))return null;
 const status=statuses[f.state?.description]||'UNKNOWN',minute=f.state?.clock;
 const stats=id=>Object.fromEntries((Array.isArray(f.statistics)?f.statistics:[]).find(s=>s.team?.id===id)?.statistics?.filter(x=>goodName(x.displayName)&&Number.isFinite(x.value)).map(x=>[x.displayName,x.value])||[]);
 const events=(Array.isArray(f.events)?f.events:[]).map(x=>{const a=String(x.time??'').match(/^(\d{1,3})(?:\+(\d{1,2}))?$/);return {minute:a?Number(a[1]):null,extra:a?.[2]?Number(a[2]):null,team:x.team?.name,player:x.player,type:x.type,assist:x.assist,detail:x.substituted}}).filter(x=>goodName(x.type));
 return {id:'hl-'+f.id,fixtureId:f.id,source:'Highlightly',competition,area:competition.area,home,away,utcDate:new Date(f.date).toISOString(),status,live:live.has(status),score:score(f.state?.score?.current),halfTime:{},minute:Number.isInteger(minute)&&minute>=0&&minute<=180?minute:null,providerMinute:Number.isInteger(minute)&&minute>=0&&minute<=180?minute:null,providerPhase:phases[f.state?.description]||null,venue:f.venue?.name??null,referees:f.referee?.name?[{name:f.referee.name,type:'REFEREE'}]:[],events,statistics:{home:stats(f.homeTeam.id),away:stats(f.awayTeam.id)},lineups:{home:[],away:[]},formations:{}};
}
export function hlLineups(raw,match){
 const d=one(raw),out={lineups:{},formations:{},substitutes:{},lineupSource:'Highlightly'};
 for(const side of ['home','away']){
  const t=d?.[side+'Team'],expected=match[side]?.id;
  if(!t||'hl-'+t.id!==expected||!Array.isArray(t.initialLineup))return null;
  const counts=String(t.formation||'').split('-').map(Number),rows=t.initialLineup;
  if(!counts.every(x=>Number.isInteger(x)&&x>0)||counts.reduce((a,b)=>a+b,1)!==11||rows.length!==counts.length+1||rows.some((r,i)=>!Array.isArray(r)||r.length!==(i===0?1:counts[i-1])))return null;
  const player=(p,grid)=>({name:p.name,number:p.number,shirtNumber:p.number,position:p.position,grid,providerPlayerId:int(p.id)?p.id:null,photo:p.logo||null,captain:p.captain===true||p.isCaptain===true});
  const xi=rows.flatMap((r,i)=>r.filter(p=>goodName(p?.name)).map((p,j)=>player(p,(i+1)+':'+(j+1))));
  if(xi.length!==11||new Set(xi.map(p=>p.shirtNumber)).size!==11)return null;
  out.lineups[side]=xi;out.formations[side]=t.formation;out.substitutes[side]=(Array.isArray(t.substitutes)?t.substitutes:[]).filter(p=>goodName(p?.name)).map(p=>player(p,null));
 }
 return out;
}
function hlPlayer(p){
 if(!int(p?.id)||!goodName(p.name))return null;
 const profile=p.profile||{};
 const birth=Date.parse(profile.birthDate);
 return {id:'hl-'+p.id,name:p.fullName||p.name,nameAliases:[p.name,p.fullName].filter(Boolean),crest:p.logo||null,source:'Highlightly',position:profile.position?.main||null,dateOfBirth:Number.isFinite(birth)?new Date(birth).toISOString().slice(0,10):null,heightCm:playerHeightCm(profile.height),nationality:profile.citizenship||null,currentTeam:profile.club?.current?{name:profile.club.current}:null};
}
export function hlRatings(raw,m){
 const rows=list(raw),ratings=[];
 for(const side of ['home','away']){
  const entry=rows.find(r=>'hl-'+r.team?.id===m[side]?.id);
  for(const p of Array.isArray(entry?.players)?entry.players:[]){
   const value=typeof p.matchRating==='string'&&p.matchRating.trim()?Number(p.matchRating):p.matchRating;
   if(!Number.isFinite(value)||value<0||value>10||!goodName(p.name)||!Number.isFinite(p.minutesPlayed)||p.minutesPlayed<=0)continue;
   ratings.push({name:p.name,team:m[side].name,side,rating:value,providerPlayerId:int(p.id)?p.id:null,photo:p.logo||null,shirtNumber:p.shirtNumber});
  }
 }
 return ratings;
}
export function createHighlightly({request,findFixture,err}){
 const links=new Map(),matchesById=new Map(),leaguesById=new Map(),clubLeagues=new Map();
 function rememberClub(t,l){if(!t||!l?.id)return t;if(clubLeagues.size>=4000&&!clubLeagues.has(t.id))clubLeagues.delete(clubLeagues.keys().next().value);const leagues=clubLeagues.get(t.id)||new Map();leagues.set(l.id,l);clubLeagues.set(t.id,leagues);return t}
 function remember(m){if(m){if(matchesById.size>=2500)matchesById.delete(matchesById.keys().next().value);matchesById.set(m.id,m);leaguesById.set(m.competition.id,m.competition);rememberClub(m.home,m.competition);rememberClub(m.away,m.competition)}return m}
 const params=x=>new URLSearchParams(x).toString();
 async function pages(path,q,ttl,max=2,limit=200){
  const items=[];
  let offset=0;
  for(let page=0;page<max;page++){
   let d;
   try{
    d=await request(path+'?'+params({...q,limit,offset}),ttl);
    if(!Array.isArray(d)&&!Array.isArray(d?.data))throw err('Highlightly returned an incomplete page.',502);
   }catch(error){
    if(page===0)throw error;
    return {items,partial:true};
   }
   const rows=list(d);
   items.push(...rows);
   const total=d?.pagination?.totalCount;
   offset+=rows.length;
   if(!Number.isFinite(total)||offset>=total)return {items,partial:false};
   if(!rows.length)break;
  }
  return {items,partial:true};
 }
 async function leagues(){
  const year=new Date().getUTCFullYear();
  const [broadResult,priority]=await Promise.all([Promise.allSettled([pages('leagues',{season:year},3600000*12,3,500)]).then(x=>x[0]),Promise.allSettled(['ET','SA','US'].map(countryCode=>pages('leagues',{countryCode},3600000*12,2,100)))]);
  const broad=broadResult.status==='fulfilled'?broadResult.value:{items:[],partial:true};
  if(broadResult.status==='rejected'&&priority.every(r=>r.status==='rejected'))throw broadResult.reason;
  const all=[...broad.items,...priority.flatMap(r=>r.status==='fulfilled'?r.value.items:[])].map(l=>hlLeague(l)).filter(Boolean);
  for(const l of all)leaguesById.set(l.id,l);
  return {competitions:[...new Map(all.map(l=>[l.id,l])).values()],partial:broad.partial||priority.some(r=>r.status==='rejected'||r.value.partial)};
 }
 async function dateMatches(date){
  const current=date===new Date().toISOString().slice(0,10),ttl=current?300000:3600000;
  const d=await pages('matches',{date},ttl,2,500);
  // If the broad feed is incomplete, preserve the requested local leagues.
  let rows=d.items,partial=d.partial;
  if(d.partial){const countries=await Promise.allSettled(['ET','SA','US'].map(countryCode=>pages('matches',{date,countryCode},current?1800000:3600000,1,100)));rows=[...rows,...countries.flatMap(r=>r.status==='fulfilled'?r.value.items:[])];}
  return {matches:[...new Map(rows.map(hlMatch).filter(Boolean).map(m=>[m.id,remember(m)])).values()],partial};
 }
 async function matched(m){
  if(String(m.id).startsWith('hl-'))return m;
  const key=[m.id,m.utcDate,m.home?.name,m.away?.name].join('|');
  let found=links.get(key);
  if(!found){
   const date=new Date(m.utcDate).toISOString().slice(0,10);
   const d=await dateMatches(date);
   found=findFixture(m,d.matches.map(x=>({fixture:{date:x.utcDate},teams:{home:x.home,away:x.away},match:x})))?.match;
   if(!found){
    const q={date,homeTeamName:m.home?.shortName||m.home?.name,awayTeamName:m.away?.shortName||m.away?.name};
    const p=await pages('matches',q,3600000,1,50);
    found=findFixture(m,p.items.map(hlMatch).filter(Boolean).map(x=>({fixture:{date:x.utcDate},teams:{home:x.home,away:x.away},match:x})))?.match;
   }
   if(!found)throw err('No unambiguous Highlightly fixture found.',404);
   if(links.size>=500)links.delete(links.keys().next().value);links.set(key,found);
  }
  return found;
 }
 async function detail(id,rich=false){
  const key='hl-'+id,old=matchesById.get(key);
  const f=one(await request('matches/'+id,old?.live?120000:old?.status==='FINISHED'?1800000:120000));
  const m=remember(hlMatch(f));
  if(!m||m.id!==key)throw err('Highlightly fixture unavailable.',404);
  if(!rich)return m;
  const due=Date.parse(m.utcDate)-Date.now()<=60*60000;
  if(due){try{const line=hlLineups(await request('lineups/'+id,900000),m);if(line)Object.assign(m,line)}catch{}}
  return m;
 }
 async function details(m,rich=true){const x=await matched(m),d=await detail(x.fixtureId,rich);if(!findFixture(m,[{fixture:{date:d.utcDate},teams:{home:d.home,away:d.away}}]))throw err('Highlightly fixture identity mismatch.',404);return d;}
 async function competition(id,kind){
  let l=leaguesById.get(id);if(!l){l=hlLeague(one(await request('leagues/'+id.slice(3),86400000)));if(l)leaguesById.set(id,l);}
  if(!l||!Number.isInteger(l.seasonId))throw err('Current league season unavailable.',404);
  if(kind==='matches'){const d=await pages('matches',{leagueId:id.slice(3),season:l.seasonId},900000,3,200);return {matches:d.items.map(hlMatch).filter(Boolean).map(remember),partial:d.partial}}
  if(kind==='standings'||kind==='teams'){
   const d=one(await request('standings?'+params({leagueId:id.slice(3),season:l.seasonId}),600000));
   const standings=(d?.groups||[]).map(g=>({type:'TOTAL',group:g.name,table:(g.standings||[]).map(x=>({position:x.position,team:rememberClub(hlTeam(x.team),l),points:x.points,playedGames:x.total?.games,won:x.total?.wins,draw:x.total?.draws,lost:x.total?.loses,goalDifference:Number.isFinite(x.total?.scoredGoals)&&Number.isFinite(x.total?.receivedGoals)?x.total.scoredGoals-x.total.receivedGoals:null})).filter(x=>x.team)}));
   return kind==='standings'?{standings}:{teams:[...new Map(standings.flatMap(g=>g.table.map(x=>[x.team.id,x.team]))).values()]};
  }
  throw err('This league feature is not supplied by Highlightly.',404);
 }
 async function form(id,since,before){
  const rows=list(await request('last-five-games?teamId='+id.slice(3),300000)).map(hlMatch).filter(Boolean);
  return {matches:rows.filter(m=>m.status==='FINISHED'&&[m.home.id,m.away.id].includes(id)&&m.utcDate.slice(0,10)>=since&&m.utcDate.slice(0,10)<=before&&Number.isInteger(m.score.home)&&Number.isInteger(m.score.away)).sort((a,b)=>Date.parse(a.utcDate)-Date.parse(b.utcDate))};
 }
 async function team(id){const t=hlTeam(one(await request('teams/'+id.slice(3),86400000)));if(!t||t.id!==id)throw err('Club unavailable.',404);
  if(!clubLeagues.has(id)){try{for(const m of list(await request('last-five-games?teamId='+id.slice(3),300000)).map(hlMatch).filter(Boolean)){if([m.home.id,m.away.id].includes(id))remember(m)}}catch{}}
  return {...t,runningCompetitions:[...(clubLeagues.get(id)?.values()||[])]};
 }
 async function player(id){const p=hlPlayer(one(await request('players/'+id.slice(3),86400000)));if(!p||p.id!==id)throw err('Player unavailable.',404);return p}
 async function search(query){const d=await pages('players',{name:query},3600000,1,20);return {players:d.items.map(hlPlayer).filter(Boolean),available:true,source:'Highlightly',partial:d.partial}}
 async function h2h(m){const x=await matched(m);const d=await request('head-2-head?'+params({teamIdOne:x.home.id.slice(3),teamIdTwo:x.away.id.slice(3)}),3600000);return {matches:list(d).map(hlMatch).filter(Boolean)}}
 async function ratings(m){const x=await matched(m),fresh=await detail(x.fixtureId);if(!findFixture(m,[{fixture:{date:fresh.utcDate},teams:{home:fresh.home,away:fresh.away}}]))throw err('Highlightly fixture identity mismatch.',404);return {match:fresh,ratings:hlRatings(await request('box-score/'+fresh.fixtureId,fresh.live?180000:1800000),fresh)}}
 return {leagues,dateMatches,detail,details,competition,form,team,player,search,h2h,ratings};
}
