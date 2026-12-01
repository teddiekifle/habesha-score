import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createDataSportsLeagues,dsLeague,dsMatch} from '../datasports-leagues.mjs';
const home={id:11,name:'Ethiopian Coffee'},away={id:12,name:'Saint George'},league={id:42,name:'Premier League',sport:'football',country:{name:'Ethiopia',code:'ET'}};
const fixture={id:13,sport:'football',startTime:'2026-11-30T13:00:00Z',status:{type:'finished'},home,away,league,homeScore:{current:2},awayScore:{current:1}};
test('DataSports league names distinguish Ethiopian Premier League and normalize real match identity',()=>{
 assert.equal(dsLeague(league).name,'Ethiopian Premier League');assert.equal(dsMatch(fixture).id,'ds-13');assert.deepEqual(dsMatch(fixture).score,{home:2,away:1});assert.equal(dsMatch(fixture).status,'FINISHED');
 assert.equal(dsMatch({...fixture,sport:'basketball'}),null);
});
test('priority country directory, standings and fixtures are actual provider records',async()=>{
 const calls=[];const ds=createDataSportsLeagues({err:message=>Error(message),request:async path=>{
  calls.push(path);
  if(path.startsWith('leagues?'))return {data:path.includes('country=ET')?[league]:path.includes('country=SA')?[{id:43,name:'Professional League',sport:'football',country:{name:'Saudi Arabia'}}]:[{id:44,name:'MLS',sport:'football',country:{name:'USA'}}]};
  if(path.endsWith('/seasons'))return {data:[{id:99}]};
  if(path.includes('/standings?'))return {data:[{name:'League',rows:[{position:1,team:home,points:29,played:12,wins:9,draws:2,losses:1,scoreDifference:12}]}]};
  if(path.includes('/fixtures?'))return {data:[fixture]};
  return null;
 }});
 const d=await ds.competitionDirectory();assert.equal(d.competitions.length,3);assert.equal(d.competitions[1].name,'Saudi Pro League');assert.equal(d.competitions[2].area.name,'United States');assert.equal(d.partial,false);
 const t=await ds.competition('ds-42','standings');assert.equal(t.standings[0].table[0].team.id,'ds-11');assert.equal(t.standings[0].table[0].points,29);
 const f=await ds.competition('ds-42','matches');assert.equal(f.matches.length,1);assert.equal(f.matches[0].score.home,2);
});
test('dedicated search handles country and common league abbreviations without inventing results',async()=>{
 const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const start=source.indexOf('function leagueSearchMatches('),end=source.indexOf('\nfunction renderDirectory()',start);assert.ok(start>=0&&end>start);
 const match=vm.runInNewContext(source.slice(start,end)+'\nleagueSearchMatches',{translateText:x=>x});
 assert.equal(match(dsLeague(league),'ethio league'),true);assert.equal(match({name:'Saudi Professional League',area:{name:'Saudi Arabia'}},'SPL'),true);assert.equal(match({name:'Major League Soccer',area:{name:'United States'}},'MLS'),true);assert.equal(match(dsLeague(league),'nonexistent'),false);
});
test('failed Highlightly Ethiopian standings fall back to the same DataSportsAPI competition, without mixing team IDs',async()=>{
 const {createServer}=await import('../server.mjs');
 const hs={id:309697,name:'Premier League',country:{name:'Ethiopia'},seasons:[{season:new Date().getUTCFullYear()}]};
 const dsLeague={id:42,name:'Premier League',sport:'football',country:{name:'Ethiopia'}};
 const host=await new Promise(resolve=>{
  const server=createServer({token:'mock',sportsKey:'',sportmonksKey:'',highlightlyKey:'hl',clockKey:'ds',fetcher:async url=>{
   if(url.includes('football-data.org'))return Response.json({competitions:[]});
   if(url.includes('highlightly.net')){
     if(url.includes('/leagues?'))return Response.json({data:[hs],pagination:{totalCount:1}});
     if(url.includes('/standings?'))return new Response('upstream failure',{status:502});
     if(url.includes('/matches?'))return Response.json({data:[]});
   }
   if(url.includes('datasportsapi.com')){
     if(url.includes('/leagues?'))return Response.json({data:url.includes('country=ET')?[dsLeague]:[]});
     if(url.includes('/42/seasons'))return Response.json({data:[{id:99}]});
     if(url.includes('/42/standings'))return Response.json({data:[{name:'Premier League',rows:[{position:1,team:home,points:29,played:12,wins:9,draws:2,losses:1,scoreDifference:12}]}]});
     if(url.includes('/42/fixtures'))return Response.json({data:[]});
   }
   return Response.json({data:[]});
  }});
  server.listen(0,'127.0.0.1',()=>resolve(server));
 });
 try{
 const base='http://127.0.0.1:'+host.address().port,d=await(await fetch(base+'/api/competitions')).json();
 const et=d.competitions.find(c=>c.id==='hl-309697');assert.deepEqual(et.alternativeIds,['ds-42']);
 const r=await fetch(base+'/api/standings/hl-309697');assert.equal(r.status,200);const x=await r.json();assert.equal(x.providerLeagueId,'ds-42');assert.equal(x.providerSource,'DataSportsAPI');assert.equal(x.standings[0].table[0].team.id,'ds-11');assert.equal(x.standings[0].table[0].points,29);
 }finally{await new Promise(resolve=>host.close(resolve))}
});

test('Highlightly club profiles join only one verified same-league team and expose squad and fixtures',async()=>{
 const {createServer}=await import('../server.mjs');
 const hs={id:309697,name:'Premier League',country:{name:'Ethiopia'},seasons:[{season:new Date().getUTCFullYear()}]};
 const hc={id:100,name:'Ethiopian Coffee'},amb={id:101,name:'Saint George'},wrong={id:102,name:'Wrong Country Club'};
 const dsTeams=[home,{id:12,name:'Saint George'},{id:14,name:'Saint George'},{id:15,name:'Wrong Country Club'}];
 const host=await new Promise(resolve=>{
  const server=createServer({token:'mock',sportsKey:'',sportmonksKey:'',highlightlyKey:'hl',clockKey:'ds',fetcher:async url=>{
   if(url.includes('football-data.org'))return Response.json({competitions:[]});
   if(url.includes('highlightly.net')){
    if(url.includes('/leagues?'))return Response.json({data:[hs],pagination:{totalCount:1}});
    if(url.includes('/standings?'))return Response.json({data:{groups:[{standings:[hc,amb,wrong].map(team=>({team,position:1}))}]}});
    if(url.includes('/teams/100'))return Response.json({data:hc});
    if(url.includes('/teams/101'))return Response.json({data:amb});
    if(url.includes('/teams/102'))return Response.json({data:wrong});
   }
   if(url.includes('datasportsapi.com')){
    if(url.includes('/leagues?'))return Response.json({data:url.includes('country=ET')?[league]:[]});
    if(url.includes('/42/seasons'))return Response.json({data:[{id:99}]});
    if(url.includes('/42/standings'))return Response.json({data:[{rows:dsTeams.map(team=>({team,position:1}))}]});
    if(url.includes('/teams/11/squad'))return Response.json({data:[{id:23,name:'Example Player'}]});
    if(url.includes('/teams/11/fixtures'))return Response.json({data:[fixture,{...fixture,id:28,home:{id:21,name:'Other'},away:{id:22,name:'Another'}}]});
    if(url.includes('/teams/11'))return Response.json({data:{...home,country:{name:'Ethiopia'},venue:{name:'Stadium'},foundedOn:'1976-01-01',colors:{primary:'#fac000',secondary:'#006633'},manager:{name:'Example Coach'}}});
    if(url.includes('/teams/15'))return Response.json({data:{id:15,name:wrong.name,country:{name:'United States'}}});
   }
   return Response.json({data:[]});
  }});server.listen(0,'127.0.0.1',()=>resolve(server));
 });
 try{
  const base='http://127.0.0.1:'+host.address().port,read=async path=>{const r=await fetch(base+path);assert.equal(r.status,200);return r.json()};
  await read('/api/competitions');await read('/api/competitions/hl-309697/teams');
  const t=await read('/api/teams/hl-100');assert.equal(t.id,'hl-100');assert.equal(t.linkedTeamId,'ds-11');assert.equal(t.founded,'1976');assert.equal(t.clubColors,'#fac000 / #006633');assert.equal(t.coachVerification.status,'provider-reported');
  assert.equal((await read('/api/teams/hl-100/squad')).squad[0].id,'ds-23');
  assert.deepEqual((await read('/api/teams/hl-100/matches')).matches.map(m=>m.id),['ds-13']);
  assert.equal((await read('/api/teams/hl-101')).linkedTeamId,undefined);
  assert.equal((await read('/api/teams/hl-102')).linkedTeamId,undefined);
  assert.deepEqual((await read('/api/teams/hl-101/squad')).squad,[]);
 }finally{await new Promise(resolve=>host.close(resolve))}
});

test('verified Saudi club aliases work from a direct profile link and never match a different country',async()=>{
 const {createServer}=await import('../server.mjs');
 let country='Saudi Arabia';
 const make=()=>new Promise(resolve=>{
  const server=createServer({token:'mock',sportsKey:'',sportmonksKey:'',highlightlyKey:'hl',clockKey:'ds',fetcher:async url=>{
   if(url.includes('highlightly.net')&&url.includes('/teams/2495916'))return Response.json({data:{id:2495916,name:'Al-Hilal Saudi'}});
   if(url.includes('datasportsapi.com')&&url.includes('/teams/48558'))return Response.json({data:{id:48558,name:'Al-Hilal',country:{name:country},venue:{name:'Venue'}}});
   return Response.json({data:[]});
  }});server.listen(0,'127.0.0.1',()=>resolve(server));
 });
 for(const expected of ['ds-48558',undefined]){
  const host=await make();try{
   const r=await fetch('http://127.0.0.1:'+host.address().port+'/api/teams/hl-2495916');assert.equal(r.status,200);
   assert.equal((await r.json()).linkedTeamId,expected);
  }finally{await new Promise(resolve=>host.close(resolve))}
  country='United Arab Emirates';
 }
});

test('missing or empty squad results are never treated as confirmed data',async()=>{
 let response=null;
 const ds=createDataSportsLeagues({err:message=>Error(message),request:async()=>response});
 assert.ok((await ds.squad('ds-11')).coverageWarning);
 response={data:[]};assert.ok((await ds.squad('ds-11')).coverageWarning);
 response={data:[{id:34,name:'Example Player'}]};assert.equal((await ds.squad('ds-11')).squad.length,1);
 assert.equal((await ds.squad('ds-11')).coverageWarning,undefined);
});
