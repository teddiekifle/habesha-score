import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,validDate,normalize} from '../server.mjs';
test('date validation',()=>{assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('bad'),false)});
test('normalizes scores and live state',()=>{const m=normalize({id:1,status:'IN_PLAY',score:{fullTime:{home:2,away:0}}});assert.equal(m.live,true);assert.equal(m.score.home,2)});
async function server(token,fetcher,fn){const s=createServer({token,fetcher});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await fn('http://127.0.0.1:'+s.address().port)}finally{await new Promise(r=>s.close(r))}}
test('missing token and validation, UI',()=>server('',fetch,async base=>{assert.equal((await fetch(base+'/api/matches?date=2026-11-28')).status,503);assert.equal((await fetch(base+'/api/matches?date=x')).status,400);assert.match(await (await fetch(base)).text(),/Habesha Score/);assert.equal((await fetch(base+'/api/unknown')).status,404)}));
test('provider token stays server side and EAT dates filtered',()=>server('test-token',async(url,o)=>{assert.equal(o.headers['X-Auth-Token'],'test-token');return Response.json({matches:[{id:1,utcDate:'2026-11-27T21:30:00Z',status:'FINISHED'},{id:2,utcDate:'2026-11-28T22:00:00Z',status:'TIMED'}]})},async base=>{const r=await fetch(base+'/api/matches?date=2026-11-28');const d=await r.json();assert.deepEqual(d.matches.map(m=>m.id),[1]);assert.ok(!JSON.stringify(d).includes('test-token'))}));
test('upstream rate limits surfaced',()=>server('limit',async()=>new Response('',{status:429}),async base=>{assert.equal((await fetch(base+'/api/matches?date=2026-11-28')).status,429)}));
test('competition, team, player and head-to-head endpoints',()=>server('directory-test',async(url,o)=>{
  assert.match(url,/^https:\/\/api\.football-data\.org\/v4\//);
  if(url.endsWith('/competitions'))return Response.json({competitions:[{id:2021,name:'Premier League'}]});
  if(url.includes('/head2head'))return Response.json({matches:[{id:5,status:'FINISHED'}]});
  if(url.includes('/teams/66'))return Response.json({id:66,name:'Club'});
  if(url.includes('/persons/99'))return Response.json({id:99,name:'Player'});
  if(url.includes('/scorers'))return Response.json({scorers:[{goals:10}]});
  if(url.endsWith('/matches/5')){assert.equal(o.headers['X-Unfold-Lineups'],'true');return Response.json({id:5,status:'FINISHED',homeTeam:{formation:'4-3-3',lineup:[{name:'Player'}]}})}
  return Response.json({matches:[{id:5,status:'FINISHED'}]});
},async base=>{
  const get=async path=>{const r=await fetch(base+path);assert.equal(r.status,200);return r.json()};
  assert.equal((await get('/api/competitions')).competitions[0].id,2021);
  assert.equal((await get('/api/matches/5/head2head')).matches[0].id,5);
  assert.equal((await get('/api/teams/66')).id,66);
  assert.equal((await get('/api/players/99')).id,99);
  assert.equal((await get('/api/competitions/PL/scorers')).scorers[0].goals,10);
  assert.equal((await get('/api/matches/5')).formations.home,'4-3-3');
  assert.equal((await get('/api/competitions/PL/matches')).matches[0].id,5);
  assert.equal((await get('/manifest.webmanifest')).display,'standalone');
  assert.equal((await fetch(base+'/sw.js')).status,200);
}));
test('standings fills missing form from finished league results in chronological order',()=>server('form-table-test',async url=>{
 if(url.includes('/standings'))return Response.json({season:{startDate:'2026-08-01'},standings:[{type:'TOTAL',table:[{team:{id:1},form:null},{team:{id:2},form:null}]}]});
 assert.match(url,/competitions\/PL\/matches\?status=FINISHED/);
 const m=(id,date,h,a,status='FINISHED')=>({id,utcDate:date,status,homeTeam:{id:1,name:'A'},awayTeam:{id:2,name:'B'},score:{fullTime:{home:h,away:a}}});
 return Response.json({matches:[m(3,'2026-09-03',0,1),m(1,'2026-09-01',2,1),m(2,'2026-09-02',1,1),m(4,'2026-09-04',1,0,'IN_PLAY')]});
},async base=>{const d=await(await fetch(base+'/api/standings/PL')).json();assert.equal(d.standings[0].table[0].form,'W,D,L');assert.equal(d.standings[0].table[1].form,'L,D,W')}));
test('date feed reconciles contradictory batch state and excludes overdue scheduled from upcoming',()=>server('status-reconcile',async(url)=>{
 const now=Date.now(),kickoff=new Date(now-3600000).toISOString(),old=new Date(now-7200000).toISOString(),fresh=new Date(now-1000).toISOString();
 const base={utcDate:kickoff,lastUpdated:old,status:'TIMED',score:{fullTime:{home:null,away:null}}};
 if(url.includes('ids='))return Response.json({matches:[{...base,id:101,status:'IN_PLAY',lastUpdated:fresh,score:{fullTime:{home:1,away:0}}},{...base,id:102,status:'FINISHED',lastUpdated:fresh,score:{fullTime:{home:2,away:1}}}]});
 if(url.endsWith('/matches/101'))return Response.json({...base,id:101,status:'TIMED'});
 if(url.endsWith('/matches/103'))return Response.json({...base,id:103});
 return Response.json({matches:[{...base,id:101},{...base,id:102},{...base,id:103}]});
},async base=>{const day=new Date(Date.now()-3600000+10800000).toISOString().slice(0,10);const d=await(await fetch(base+'/api/matches?date='+day)).json();assert.deepEqual(d.matches.map(x=>x.category),['live','finished','pending']);assert.equal(d.pendingCount,1);assert.equal(d.matches[0].score.home,1)}));
test('startup shell responses are marked for the offline cache',()=>server('',fetch,async base=>{for(const path of ['/','/app.js','/match-clock.js','/styles.css','/sw.js']){const r=await fetch(base+path);assert.equal(r.status,200);assert.equal(r.headers.get('X-Habesha-App'),'1')}}));
test('newly completed fixture invalidates table and refreshes form without adding duplicate points',()=>{const now=Date.now(),recent=new Date(now-3600000).toISOString(),prior=new Date(now-86400000*3).toISOString();const c={id:2021,code:'PL'},homeTeam={id:1,name:'A'},awayTeam={id:2,name:'B'};const m=(id,date,h,a)=>({id,utcDate:date,competition:c,status:'FINISHED',homeTeam,awayTeam,score:{fullTime:{home:h,away:a}}});let final=false,tableCalls=0;return server('form-refresh',async url=>{
 if(url.includes('/standings')){tableCalls++;return Response.json({competition:c,season:{startDate:new Date(now-86400000*10).toISOString().slice(0,10)},standings:[{type:'TOTAL',table:[{team:homeTeam,playedGames:final?2:1,points:final?4:1,form:'D'},{team:awayTeam,playedGames:final?2:1,points:1,form:'D'}]}]})}
 if(url.includes('/competitions/PL/matches'))return Response.json({matches:[m(1,prior,0,0)]});
 if(url.endsWith('/matches/2')){final=true;return Response.json(m(2,recent,2,0))}
 return Response.json({matches:[]});
},async base=>{const get=async p=>await(await fetch(base+p)).json();const a=await get('/api/standings/PL');assert.equal(a.standings[0].table[0].form,'D');await get('/api/matches/2');const b=await get('/api/standings/PL');assert.equal(tableCalls,2);assert.equal(b.standings[0].table[0].form,'D,W');assert.equal(b.standings[0].table[0].points,4);assert.equal(b.standings[0].table[1].form,'D,L');const again=await get('/api/standings/PL');assert.equal(again.standings[0].table[0].form,'D,W');assert.equal(again.standings[0].table[0].points,4)})});
test('club matches are requested around today, include recent results, and are sorted across competitions',()=>server('club-fixtures',async url=>{
 const u=new URL(url),from=u.searchParams.get('dateFrom'),to=u.searchParams.get('dateTo');
 assert.equal(u.pathname,'/v4/teams/66/matches');assert.equal(u.searchParams.get('limit'),'100');
 const now=Date.now(),date=offset=>new Date(now+offset*86400000).toISOString();
 assert.ok(Date.parse(from)<now&&Date.parse(to)>now);
 const m=(id,offset,status,competition)=>({id,utcDate:date(offset),status,competition:{name:competition}});
 return Response.json({matches:[m(3,4,'TIMED','Premier League'),m(1,-3,'FINISHED','Premier League'),m(4,90,'TIMED','Premier League'),m(2,-1,'FINISHED','Champions League')]});
},async base=>{
 const r=await fetch(base+'/api/teams/66/matches');assert.equal(r.status,200);const d=await r.json();
 assert.deepEqual(d.matches.map(m=>m.id),[1,2,3]);assert.equal(d.matches[0].status,'FINISHED');assert.equal(d.matches[2].status,'TIMED');
}));
test('missing enhanced live coverage preserves primary data and explains missing ratings',()=>server('fixture-coverage',async url=>{
 if(url.includes('football-data.org'))return Response.json({id:1,status:'IN_PLAY',utcDate:'2026-11-30T17:30:00Z',homeTeam:{id:2,name:'Club A',lineup:[{name:'Primary player'}]},awayTeam:{id:3,name:'Club B'},score:{fullTime:{home:1,away:2}},goals:[{minute:10,scorer:{name:'Primary player'}}]});
 return Response.json({data:[]})
},async base=>{
 const r=await fetch(base+'/api/matches/1/rich');assert.equal(r.status,200);const d=await r.json();assert.equal(d.lineups.home[0].name,'Primary player');assert.equal(d.goals.length,1);assert.ok(d.coverageWarning);
 const ratings=await(await fetch(base+'/api/matches/1/ratings')).json();assert.deepEqual(ratings.ratings,[]);assert.ok(ratings.coverageWarning);
}));

test('keeps earlier fixture pages when the primary feed and a later Sportmonks page fail',async()=>{
 const date='2026-12-02';
 const league={id:123,name:'Primera División',country:{name:'Spain'}};
 const fixture={id:998,starting_at_timestamp:Date.parse(date+'T18:00:00Z')/1000,league,state:{developer_name:'NOT_STARTED'},participants:[
  {id:12,name:'Home',meta:{location:'home'}},{id:13,name:'Away',meta:{location:'away'}}
 ]};
 const s=createServer({token:'primary',sportmonksKey:'alternate',clockKey:'',highlightlyKey:'',fetcher:async url=>{
  const u=new URL(url);
  if(u.hostname==='api.football-data.org')return new Response(null,{status:429});
  if(u.pathname.endsWith('/'+date)&&u.searchParams.get('page')==='1')return Response.json({data:[fixture],pagination:{has_more:true}});
  if(u.pathname.endsWith('/'+date))return new Response(null,{status:429});
  return Response.json({data:[],pagination:{has_more:false}});
 }});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/matches?date='+date);
  assert.equal(r.status,200);
  const data=await r.json();
  assert.deepEqual(data.matches.map(m=>m.id),['sm-998']);
  assert.equal(data.matches[0].competition.name,'La Liga');
  assert.equal(data.matches[0].competition.id,'sm-123');
  assert.match(data.coverageWarning,/fixture feeds are incomplete/);
  assert.equal(data.fixtureCoverage.find(f=>f.provider==='Sportmonks'&&f.date===date).status,'partial');
 }finally{await new Promise(resolve=>s.close(resolve))}
});

test('Spain’s Primera División and LaLiga are merged without changing identifiers or other countries',async()=>{
 const s=createServer({token:'primary',sportmonksKey:'alternate',clockKey:'',highlightlyKey:'',fetcher:async url=>{
  if(url.includes('football-data.org'))return Response.json({competitions:[
   {id:2014,code:'PD',name:'Primera Division',area:{name:'Spain'}},
   {id:22,name:'Primera División',area:{name:'Uruguay'}}
  ]});
  return Response.json({data:[{id:564,name:'LaLiga EA Sports',country:{name:'Spain'}}]});
 }});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const d=await(await fetch('http://127.0.0.1:'+s.address().port+'/api/competitions')).json();
  assert.equal(d.competitions.length,2);
  const spain=d.competitions.find(c=>c.id===2014);
  assert.equal(spain.name,'La Liga');
  assert.deepEqual(spain.alternativeIds,['sm-564']);
  assert.equal(d.competitions.find(c=>c.id===22).name,'Primera División');
 }finally{await new Promise(resolve=>s.close(resolve))}
});

test('La Liga Fixtures reuses the daily feed when the league endpoint is rate limited',()=>{
 const date='2026-12-02',competition={id:2014,code:'PD',name:'Primera Division',area:{name:'Spain'}};
 return server('league-token',async url=>{
  if(url.includes('/competitions/PD/matches'))return new Response(null,{status:429});
  if(url.includes('/matches?dateFrom='))return Response.json({matches:[
   {id:12,utcDate:date+'T17:00:00Z',status:'FINISHED',competition},
   {id:13,utcDate:date+'T19:00:00Z',status:'TIMED',competition:{id:2021,code:'PL',name:'Premier League'}}
  ]});
  return Response.json({matches:[]});
 },async base=>{
  assert.equal((await fetch(base+'/api/matches?date='+date)).status,200);
  const r=await fetch(base+'/api/competitions/PD/matches');
  assert.equal(r.status,200);
  const data=await r.json();
  assert.deepEqual(data.matches.map(m=>m.id),[12]);
  assert.equal(data.matches[0].competition.name,'La Liga');
  assert.match(data.coverageWarning,/league schedule feed is unavailable/);
 });
});

test('Highlightly cooldown blocks repeated requests and keeps verified club profiles available',async()=>{
 let highlightlyCalls=0;
 const s=createServer({token:'',highlightlyKey:'hl',clockKey:'ds',sportmonksKey:'',fetcher:async url=>{
  if(url.includes('highlightly.net')){
   highlightlyCalls++;
   return new Response(null,{status:429,headers:{'Retry-After':'125'}});
  }
  if(url.includes('datasportsapi.com')&&url.endsWith('/teams/112244')){
   return Response.json({data:{id:112244,name:'Al-Nassr',country:{name:'Saudi Arabia'},venue:{name:'Al-Awwal Park'}}});
  }
  return new Response(null,{status:404});
 }});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const base='http://127.0.0.1:'+s.address().port;
  const first=await fetch(base+'/api/players/hl-10');
  assert.equal(first.status,429);
  assert.equal(first.headers.get('retry-after'),'125');
  const second=await fetch(base+'/api/players/hl-11');
  assert.equal(second.status,429);
  const club=await(await fetch(base+'/api/teams/hl-2501873')).json();
  assert.equal(club.id,'hl-2501873');
  assert.equal(club.linkedTeamId,'ds-112244');
  assert.equal(club.venue,'Al-Awwal Park');
  const fallback=await(await fetch(base+'/api/teams/hl-2495916')).json();
  assert.equal(fallback.name,'Al-Hilal Saudi');
  assert.equal(fallback.area.name,'Saudi Arabia');
  assert.match(fallback.coverageWarning,/Only basic club information/);
  assert.equal(fallback.venue,undefined);
  assert.equal((await fetch(base+'/api/teams/hl-99')).status,429);
  assert.equal(highlightlyCalls,1);
 }finally{await new Promise(resolve=>s.close(resolve))}
});

test('Saudi standings keep Highlightly club IDs and use paged verified league results for form',async()=>{
 const leagueId=262041,dsLeagueId=195250,year=new Date().getUTCFullYear();
 const clubs=[{id:2495916,name:'Al-Hilal Saudi'},{id:2501873,name:'Al-Nassr'}];
 const home={id:48558,name:'Al-Hilal'},away={id:112244,name:'Al-Nassr'};
 const fixture=(i,score,league=dsLeagueId,status='finished')=>({
  id:i,sport:'football',league:{id:league,name:'Pro League',country:{name:'Saudi Arabia'}},home,away,
  startTime:'2026-11-'+String(i+10).padStart(2,'0')+'T17:00:00Z',status:{type:status},
  homeScore:{current:score[0]},awayScore:{current:score[1]}
 });
 const pages=[];
 const s=createServer({token:'',highlightlyKey:'hl',clockKey:'ds',sportmonksKey:'',fetcher:async url=>{
  const u=new URL(url);
  if(u.hostname.includes('highlightly')){
   if(u.pathname.endsWith('/leagues/'+leagueId))return Response.json({id:leagueId,name:'Pro League',country:{name:'Saudi Arabia'},seasons:[{season:year}]});
   if(u.pathname.endsWith('/standings'))return Response.json({groups:[{name:'Saudi Professional League',standings:clubs.map((team,i)=>({team,position:i+1,points:18-i,total:{games:13}}))}]});
   return new Response(null,{status:429});
  }
  if(u.pathname.endsWith('/seasons'))return Response.json({data:[{id:60,startYear:year}]});
  const page=Number(u.searchParams.get('page'));pages.push(page);
  return Response.json(page===0?{data:[fixture(7,[9,0],99),fixture(6,[8,0],dsLeagueId,'inprogress'),fixture(5,[2,2]),fixture(4,[2,0])],meta:{hasNextPage:true}}:
   {data:[fixture(3,[0,1]),fixture(2,[1,2]),fixture(1,[1,0])],meta:{hasNextPage:false}});
 }});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/standings/hl-'+leagueId);
  assert.equal(r.status,200);
  const data=await r.json(),[hilal,nassr]=data.standings[0].table;
  assert.deepEqual(pages,[0,1]);
  assert.equal(hilal.team.id,'hl-2495916');
  assert.equal(hilal.points,18);
  assert.equal(hilal.form,'W,L,L,W,D');
  assert.equal(nassr.form,'L,W,W,L,D');
  assert.equal(data.formCoverageWarning,undefined);
 }finally{await new Promise(resolve=>s.close(resolve))}
});
