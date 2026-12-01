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
export function dsPlayer(p){return idOK(p?.id)&&nameOK(p.name)?{id:'ds-'+p.id,name:p.name,crest:p.image||null,position:p.position||null,nationality:p.country?.name||null,dateOfBirth:p.dateOfBirth||null,shirtNumber:p.jerseyNumber??null,source:'DataSportsAPI'}:null}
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
  return {matches,partial:good.length!==results.length};
 }
 async function season(id){
  const d=await request('leagues/'+id+'/seasons',43200000),year=new Date().getUTCFullYear(),s=rows(d).find(x=>idOK(x.id)&&(!Number.isInteger(x.startYear)||x.startYear<=year));
  if(!s)throw err('League season unavailable from DataSportsAPI.',404);return s.id;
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
 return {competitionDirectory,dayMatches,competition,match,team,squad,teamMatches,form,player};
}
