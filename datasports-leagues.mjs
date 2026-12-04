import {personName,playerHeightCm,validPlayerQuery} from './public/player-directory.js';
// DataSportsAPI league directory and profiles, using the existing shared request budget.
const idOK=n=>Number.isSafeInteger(n)&&n>0;
const rows=r=>Array.isArray(r?.data)?r.data:[];
const targets=['ET','SA','US'];
const nameOK=n=>typeof n==='string'&&!!n.trim();
const statusOf=f=>{const s=f?.status||{};if(s.type==='finished')return 'FINISHED';if(s.phase==='break')return 'PAUSED';if(s.type==='inprogress')return s.period==='penalties'?'PENALTY_SHOOTOUT':['overtime1','overtime2'].includes(s.period)?'EXTRA_TIME':'IN_PLAY';if(s.type==='notstarted')return 'TIMED';if(s.type==='postponed'||s.phase==='postponed')return 'POSTPONED';if(s.type==='canceled')return 'CANCELLED';if(s.type==='interrupted')return 'SUSPENDED';return 'UNKNOWN'};
const live=new Set(['IN_PLAY','PAUSED','EXTRA_TIME','PENALTY_SHOOTOUT']);
export function dsLeague(l){
 if(!idOK(l?.id)||!nameOK(l.name))return null;
 const country=l.country?.name||l.category||'International',area=country==='USA'?'United States':country;
 let name=l.name;
 if(area==='Ethiopia'&&/^premier league$/i.test(name))name='Ethiopian Premier League';
 if(area==='Saudi Arabia'&&/^(?:saudi )?(?:prof(?:essional)?\.? |pro )league$/i.test(name))name='Saudi Pro League';
 return {id:'ds-'+l.id,name,emblem:l.image||null,area:{name:area},source:'DataSportsAPI'};
}
export function dsTeam(t){return idOK(t?.id)&&nameOK(t.name)?{id:'ds-'+t.id,name:t.name,shortName:t.shortName||t.name,crest:t.image||null}:null}
export function dsPlayer(p){return idOK(p?.id)&&nameOK(p.name)?{id:'ds-'+p.id,name:p.name,crest:p.image||null,position:p.position||null,nationality:p.country?.name||null,dateOfBirth:p.dateOfBirth||null,heightCm:playerHeightCm(p.heightCm),shirtNumber:p.jerseyNumber??null,currentTeam:dsTeam(p.team),source:'DataSportsAPI'}:null}
export function dsMatch(f){
 const home=dsTeam(f?.home),away=dsTeam(f?.away),competition=dsLeague(f?.league);
 if(!idOK(f?.id)||f.sport!=='football'||!home||!away||!competition||!Number.isFinite(Date.parse(f.startTime)))return null;
 const status=statusOf(f),h=f.homeScore?.current,a=f.awayScore?.current,score={};
 if(Number.isInteger(h)&&h>=0)score.home=h;if(Number.isInteger(a)&&a>=0)score.away=a;
 const ht={};if(Number.isInteger(f.homeScore?.periods?.period1))ht.home=f.homeScore.periods.period1;if(Number.isInteger(f.awayScore?.periods?.period1))ht.away=f.awayScore.periods.period1;
 return {id:'ds-'+f.id,fixtureId:f.id,source:'DataSportsAPI',competition,area:competition.area,home,away,status,live:live.has(status),utcDate:new Date(f.startTime).toISOString(),score,halfTime:ht,minute:null,venue:f.venue?.name||null,lineups:{home:[],away:[]},formations:{},statistics:{home:{},away:{}},events:[]};
}
export function createDataSportsLeagues({request,err}){
 const query=o=>new URLSearchParams(o).toString();
 async function competitionDirectory(){
  const results=await Promise.allSettled(targets.map(country=>request('leagues?'+query({sport:'football',country}),43200000)));
  const good=results.filter(r=>r.status==='fulfilled'&&Array.isArray(r.value?.data));
  const competitions=[...new Map(good.flatMap(r=>rows(r.value)).filter(l=>!l.sport||l.sport==='football').map(dsLeague).filter(Boolean).map(l=>[l.id,l])).values()];
  return {competitions,partial:good.length!==results.length||good.some(r=>r.value.meta?.complete===false),sources:results.map((r,i)=>({country:targets[i],available:r.status==='fulfilled'&&Array.isArray(r.value?.data),count:r.status==='fulfilled'?rows(r.value).length:0}))};
 }
 async function dayMatches(date){
  const results=await Promise.allSettled(targets.map(country=>request('fixtures?'+query({date,sport:'football',country,tz:'Africa/Addis_Ababa'}),3600000)));
  const good=results.filter(r=>r.status==='fulfilled'&&Array.isArray(r.value?.data));
  const matches=[...new Map(good.flatMap(r=>rows(r.value)).map(dsMatch).filter(Boolean).map(m=>[m.id,m])).values()];
  const sources=results.map((r,i)=>{
   const data=r.status==='fulfilled'?r.value:null;
   const status=!Array.isArray(data?.data)?'unavailable':data.meta?.complete===false||data.meta?.hasNextPage||data.meta?.nextCursor?'partial':'complete';
   return {provider:'DataSportsAPI',country:targets[i],date,status,count:rows(data).length};
  });
  return {matches,partial:sources.some(x=>x.status!=='complete'),sources};
 }
 async function season(id){
  const d=await request('leagues/'+id+'/seasons',43200000),year=new Date().getUTCFullYear(),s=rows(d).find(x=>idOK(x.id)&&(!Number.isInteger(x.startYear)||x.startYear<=year));
  if(!s)throw err('League season unavailable from DataSportsAPI.',404);return s.id;
 }
 async function recentLeagueResults(id,required){
  const number=id.slice(3),seasonId=await season(number);
  const fixtures=new Map(),counts=new Map();
  // Use recent pages only. Upcoming and postponed fixtures cannot supply W/D/L.
  for(let page=0;page<6;page++){
   const data=await request('leagues/'+number+'/fixtures?'+query({season:seasonId,type:'recent',page}),900000);
   if(!Array.isArray(data?.data))break;
   for(const match of data.data.map(dsMatch)){
    if(!match||match.competition.id!==id||fixtures.has(match.id)||match.status!=='FINISHED'||
      !Number.isInteger(match.score.home)||!Number.isInteger(match.score.away))continue;
    fixtures.set(match.id,match);
    for(const team of [match.home,match.away])counts.set(team.id,(counts.get(team.id)||0)+1);
   }
   if(data.meta?.hasNextPage===false||!data.data.length||[...required].every(([id,count])=>(counts.get(id)||0)>=count))break;
  }
  return [...fixtures.values()];
 }
 async function competition(id,kind){
  const n=id.slice(3),s=await season(n);
  if(kind==='matches'){
   const r=await Promise.allSettled(['recent','upcoming'].map(type=>request('leagues/'+n+'/fixtures?'+query({season:s,type,page:0}),900000)));
   const good=r.filter(x=>x.status==='fulfilled'&&Array.isArray(x.value?.data));
   if(!good.length)throw err('League fixtures unavailable from DataSportsAPI.',404);
   return {matches:[...new Map(good.flatMap(x=>rows(x.value)).map(dsMatch).filter(Boolean).map(m=>[m.id,m])).values()],partial:good.length!==r.length||good.some(x=>x.value.meta?.hasNextPage)};
  }
  if(kind==='standings'||kind==='teams'){
   const d=await request('leagues/'+n+'/standings?'+query({season:s,group:'all'}),900000);
   if(!Array.isArray(d?.data))throw err('League table unavailable from DataSportsAPI.',404);
   const groups=d.data.length&&Array.isArray(d.data[0]?.rows)?d.data:[{name:d.meta?.group,rows:d.data}];
   const standings=groups.map(g=>({type:'TOTAL',group:g.name,table:g.rows.map(x=>({position:x.position,team:dsTeam(x.team),points:x.points,playedGames:x.played,won:x.wins,draw:x.draws,lost:x.losses,goalDifference:x.scoreDifference})).filter(x=>x.team)}));
   return kind==='standings'?{standings}:{teams:[...new Map(standings.flatMap(g=>g.table.map(x=>[x.team.id,x.team]))).values()]};
  }
  throw err('League feature not supplied by DataSportsAPI.',404);
 }
 async function match(id){const d=await request('fixtures/'+id.slice(3),60000),m=dsMatch(d?.data);if(!m||m.id!==id)throw err('Match unavailable.',404);return m}
 async function team(id){
  const d=await request('teams/'+id.slice(3),86400000),t=d?.data,basic=dsTeam(t);if(!basic||basic.id!==id)throw err('Club unavailable.',404);
  const colors=[t.colors?.primary,t.colors?.secondary].filter(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x));
  return {...basic,source:'DataSportsAPI',area:{name:t.country?.name},venue:t.venue?.name,founded:typeof t.foundedOn==='string'&&/^\d{4}/.test(t.foundedOn)?t.foundedOn.slice(0,4):null,clubColors:colors.length?[...new Set(colors)].join(' / '):null,coach:t.manager?.name?{name:t.manager.name}:null};
 }
 async function squad(id){const d=await request('teams/'+id.slice(3)+'/squad',43200000);
  if(!Array.isArray(d?.data))return {squad:[],coverageWarning:'Squad temporarily unavailable from DataSportsAPI. Please retry.'};
  const squad=rows(d).map(dsPlayer).filter(Boolean);return squad.length?{squad}:{squad,coverageWarning:'No squad records supplied by DataSportsAPI.'};
 }
 async function teamMatches(id,recentOnly=false){
  const r=await Promise.allSettled((recentOnly?['recent']:['recent','upcoming']).map(type=>request('teams/'+id.slice(3)+'/fixtures?'+query({type,page:0}),900000)));
  const good=r.filter(x=>x.status==='fulfilled'&&Array.isArray(x.value?.data));if(!good.length)throw err('Club fixtures unavailable.',404);
  return {matches:[...new Map(good.flatMap(x=>rows(x.value)).map(dsMatch).filter(m=>m&&[m.home.id,m.away.id].includes(id)).map(m=>[m.id,m])).values()].sort((a,b)=>Date.parse(a.utcDate)-Date.parse(b.utcDate))};
 }
 async function form(id,since,before){const d=await teamMatches(id,true);return {matches:d.matches.filter(m=>m.status==='FINISHED'&&m.utcDate.slice(0,10)>=since&&m.utcDate.slice(0,10)<=before&&Number.isInteger(m.score.home)&&Number.isInteger(m.score.away)&&[m.home.id,m.away.id].includes(id))}}
 async function player(id){const d=await request('players/'+id.slice(3),86400000),p=dsPlayer(d?.data);if(!p||p.id!==id)throw err('Player profile unavailable.',404);return p;}
 async function linkedPlayer(profile){
  const dob=String(profile?.dateOfBirth||'');
  if(!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(dob))return null;
  const names=[...new Set([profile?.name,...(profile?.nameAliases||[])].map(validPlayerQuery).filter(Boolean))];
  const aliases=new Set(names.map(personName));
  const queries=names.filter(n=>!/^\p{L}\./u.test(n)).sort((a,b)=>b.split(' ').length-a.split(' ').length).slice(0,3);
  const candidates=new Set();
  for(const name of queries){
   const result=await request('search?'+query({q:name,type:'player'}),21600000);
   if(!Array.isArray(result?.data))continue;
   for(const hit of result.data){
    if(hit.type==='player'&&hit.sport==='football'&&idOK(hit.id)&&aliases.has(personName(hit.name)))candidates.add('ds-'+hit.id);
   }
   if(candidates.size>5)return null;
   if(candidates.size){
    const profiles=await Promise.all([...candidates].map(id=>player(id).catch(()=>null)));
    if(profiles.includes(null))return null;
    const matches=profiles.filter(p=>aliases.has(personName(p.name))&&String(p.dateOfBirth||'').slice(0,10)===dob.slice(0,10));
    if(matches.length===1)return matches[0];
    if(matches.length>1)return null;
   }
  }
  return null;
 }
 async function playerStats(profile){
  const path='players/'+profile.id.slice(3);
  const [career,national]=await Promise.all([request(path+'/career',1800000),request(path+'/national-team',1800000)]);
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const nationalTeams=rows(national).map(r=>({team:dsTeam(r.team),appearances:count(r.appearances),goals:count(r.goals)})).filter(r=>r.team);
  const nationalIds=new Set(nationalTeams.map(r=>r.team.id));
  const nationality=personName(profile.nationality);
  const nationalCompetition=/^(?:(?:FIFA )?World Cup(?: Qual(?:\.|ification|ifiers)?(?: .+)?)?|International Friendly Games|(?:UEFA )?Nations League(?: [A-D])?|Copa Am[eé]rica|(?:UEFA )?Euro(?:pean Championship)?(?: Qual(?:\.|ification|ifiers)?(?: .+)?)?|Africa Cup of Nations(?: Qual(?:\.|ification|ifiers)?(?: .+)?)?|(?:AFC )?Asian Cup(?: Qual(?:\.|ification|ifiers)?(?: .+)?)?|CONCACAF Gold Cup)$/i;
  const groups={club:[],national:[],other:[]};
  const seen=new Set();
  for(const r of rows(career)){
   if(r.type!=='overall'||!idOK(r.league?.id)||!idOK(r.season?.id)||!nameOK(r.league.name))continue;
   const team=dsTeam(r.team),season=r.season.year||r.season.name;
   if(!nameOK(season))continue;
   const key=[r.league.id,r.season.id,team?.id].join(':');
   if(seen.has(key))continue;
   seen.add(key);
   const statistics=Object.fromEntries(['appearances','goals','assists','cleanSheets','saves'].map(k=>[k,count(r.statistics?.[k])]));
   if(Object.values(statistics).every(v=>v===null))continue;
   let section='other';
   const isCountryCompetition=team&&nationality&&personName(team.name)===nationality&&nationalCompetition.test(r.league.name);
   if(team&&(nationalIds.has(team.id)||isCountryCompetition))section='national';
   else if(team&&(team.id===profile.currentTeam?.id||r.league.country?.name||/^(?:UEFA (?:Champions League|Europa League|Conference League|Super Cup)|(?:FIFA )?Club World Cup|AFC Champions League(?: Elite| Two)?|Copa Libertadores|Copa Sudamericana|CAF Champions League|CONCACAF Champions Cup)$/i.test(r.league.name)))section='club';
   groups[section].push({team,competition:r.league.name,season,statistics});
  }
  return {...groups,nationalTeams,source:'DataSportsAPI',historyFrom:career?.meta?.historyFrom||null,
   coverageWarning:!Array.isArray(career?.data)||!Array.isArray(national?.data)?'Some player statistics are temporarily unavailable.':null};
 }
 return {competitionDirectory,dayMatches,competition,recentLeagueResults,match,team,squad,teamMatches,form,player,linkedPlayer,playerStats};
}
