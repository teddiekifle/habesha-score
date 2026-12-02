import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPlayerQuery,sportmonksPlayer,ratingPlayerReference,playerHeightCm} from '../public/player-directory.js';
import {createServer} from '../server.mjs';
test('player finder accepts real international names and validates query bounds',()=>{
 assert.equal(validPlayerQuery('  Erling   Haaland  '),'Erling Haaland');assert.equal(validPlayerQuery('Jurriën Timber'),'Jurriën Timber');assert.equal(validPlayerQuery('አቤል ያለው'),'አቤል ያለው');assert.equal(validPlayerQuery('A'),null);assert.equal(validPlayerQuery('..'),null);assert.equal(validPlayerQuery('a'.repeat(61)),null);
});
test('players from ratings and search have provider-scoped identity',()=>{
 const p=sportmonksPlayer({id:12,display_name:'Player Name',nationality:{name:'Norway'},position:{name:'Forward'}});
 assert.equal(p.id,'sm-12');assert.equal(p.name,'Player Name');assert.equal(p.position,'Forward');
 assert.equal(ratingPlayerReference({providerPlayerId:12,name:'Player Name'},'Sportmonks').id,p.id);
 assert.equal(ratingPlayerReference({providerPlayerId:12,name:'Player Name'},'API-Football'),null);
 assert.equal(sportmonksPlayer({id:0,name:'Unknown'}),null);
});
test('player name search and provider-scoped profile use the actual provider response',async()=>{
 let calls=0;const raw={id:12,display_name:'Erling Haaland',nationality:{name:'Norway'},position:{name:'Forward'},date_of_birth:'2000-07-21'};
 const s=createServer({token:'',sportmonksKey:'private-token',fetcher:async(url,opts)=>{calls++;assert.equal(opts.headers.Authorization,'private-token');if(url.includes('/players/search/')){assert.match(url,/players\/search\/Erling%20Haaland/);return Response.json({data:[raw]})}assert.match(url,/players\/12\?/);return Response.json({data:raw})}});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+s.address().port;const result=await(await fetch(base+'/api/players/search?q=Erling%20Haaland')).json();assert.equal(result.available,true);assert.equal(result.players[0].id,'sm-12');assert.ok(!JSON.stringify(result).includes('private-token'));const profile=await(await fetch(base+'/api/players/sm-12')).json();assert.equal(profile.name,'Erling Haaland');assert.equal((await fetch(base+'/api/players/search?q=A')).status,400);assert.equal(calls,2)}
 finally{await new Promise(r=>s.close(r))}
});
test('primary-provider player portrait requires exact name and birth date, rejecting ambiguous matches',async()=>{
 const {matchPlayerPortrait}=await import('../public/player-directory.js');
 const primary={name:'Kepa Arrizabalaga',dateOfBirth:'1994-10-03'};
 const correct={id:7,display_name:'Kepa Arrizabalaga',date_of_birth:'1994-10-03',image_path:'https://cdn.example.test/player.png'};
 assert.deepEqual(matchPlayerPortrait(primary,[correct]),{crest:correct.image_path,portraitSource:'Sportmonks'});
 assert.equal(matchPlayerPortrait(primary,[{...correct,date_of_birth:'1995-10-03'}]),null);
 assert.equal(matchPlayerPortrait(primary,[correct,{...correct,id:8}]),null);
 assert.equal(matchPlayerPortrait({...primary,dateOfBirth:null},[correct]),null);
 assert.equal(matchPlayerPortrait(primary,[{...correct,display_name:'Different Player'}]),null);
});
test('primary player profile receives only a verified provider portrait while preserving identity',async()=>{
 const primary={id:3189,name:'Kepa Arrizabalaga',dateOfBirth:'1994-10-03',nationality:'Spain'};
 const server=createServer({token:'primary',sportmonksKey:'secondary',fetcher:async url=>url.includes('football-data.org')?Response.json(primary):Response.json({data:[{id:12,display_name:primary.name,date_of_birth:primary.dateOfBirth,image_path:'https://cdn.example.test/kepa.png'}]})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{const data=await(await fetch('http://127.0.0.1:'+server.address().port+'/api/players/3189')).json();assert.equal(data.id,3189);assert.equal(data.name,primary.name);assert.equal(data.crest,'https://cdn.example.test/kepa.png');assert.equal(data.portraitSource,'Sportmonks')}finally{await new Promise(r=>server.close(r))}
});

test('lineup player links preserve the owning provider identity',async()=>{
 const {lineupPlayerReference}=await import('../public/player-directory.js');
 const row={providerPlayerId:42,name:'Player Name',photo:'https://example.test/42.png'};
 for(const [source,id] of [['DataSportsAPI','ds-42'],['Highlightly','hl-42'],['Sportmonks','sm-42'],['API-Football','af-42']]){
  const player=lineupPlayerReference(row,source);
  assert.equal(player.id,id);
  assert.equal(player.crest,row.photo);
 }
 assert.equal(lineupPlayerReference(row,'unknown'),null);
 assert.equal(lineupPlayerReference({id:42,name:'Player Name'},'football-data.org').id,'42');
});

test('player profile statistics split club and country, preserve zero and omit missing values',async()=>{
 const team={id:80,name:'Example Club'},country={id:90,name:'Example Country'};
 const league={id:100,name:'Example League',country:{name:'Example Country'}},cup={id:200,name:'World Cup'};
 const season={id:300,year:'26/27'};
 const row=(team,league,statistics,type='overall')=>({team,league,season,statistics,type});
 const server=createServer({token:'',clockKey:'clock',fetcher:async url=>{
  const path=new URL(url).pathname;
  if(path.endsWith('/career'))return Response.json({data:[
   row(team,league,{goals:0,assists:2,appearances:10}),row(team,league,{goals:0,assists:2},'home'),
   row(country,cup,{cleanSheets:3,saves:12,appearances:4})],meta:{historyFrom:'2025-01-01'}});
  if(path.endsWith('/national-team'))return Response.json({data:[{team:country,appearances:4,goals:0}]});
  if(path.endsWith('/42'))return Response.json({data:{id:42,name:'Example Player',position:'goalkeeper',heightCm:193,country:{name:country.name},team}});
  return new Response(null,{status:404});
 }});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const profile=await (await fetch(origin+'/api/players/ds-42')).json();
  assert.equal(profile.currentTeam.id,'ds-80');
  assert.equal(profile.heightCm,193);
  const result=await (await fetch(origin+'/api/players/ds-42/statistics')).json();
  assert.equal(result.club.length,1);
  assert.equal(result.club[0].statistics.goals,0);
  assert.equal(result.club[0].statistics.cleanSheets,null);
  assert.equal(result.national[0].statistics.cleanSheets,3);
  assert.equal(result.nationalTeams[0].goals,0);
  assert.equal(result.other.length,0);
  assert.equal(result.historyFrom,'2025-01-01');
 }finally{await new Promise(r=>server.close(r))}
});

test('country competition stats survive a separate national-team endpoint outage',async()=>{
 const {createDataSportsLeagues}=await import('../datasports-leagues.mjs');
 const ds=createDataSportsLeagues({err:message=>Error(message),request:async path=>path.endsWith('/career')?{data:[{
  type:'overall',team:{id:8,name:'Brazil'},league:{id:9,name:'World Cup Qual. CONMEBOL'},
  season:{id:10,year:'2026'},statistics:{appearances:9,cleanSheets:4}
 }]}:null});
 const stats=await ds.playerStats({id:'ds-1',nationality:'Brazil'});
 assert.equal(stats.national[0].statistics.cleanSheets,4);
 assert.deepEqual(stats.club,[]);
 assert.ok(stats.coverageWarning);
});

test('provider heights normalize centimeters and explicit meter formats',()=>{
 for(const value of [193,'193','193 cm','1.93 m','1,93 m'])assert.equal(playerHeightCm(value),193);
 for(const value of [null,'Unknown','1.93',0,999,'193px'])assert.equal(playerHeightCm(value),null);
 assert.equal(sportmonksPlayer({id:1,name:'Player',height:193}).heightCm,193);
});

test('a national-team player record gains a verified club, height, and cross-league stats fallback',async()=>{
 const primary={id:3641,name:'Example Keeper',dateOfBirth:'1992-05-11',nationality:'Belgium',shirtNumber:1,currentTeam:{id:805,name:'Belgium'}};
 const club={id:20,name:'Example Spanish Club',type:'domestic'};
 const country={id:21,name:'Belgium',type:'national'};
 const retired={id:22,name:'Example English Club',type:'domestic'};
 const sm={id:1314,name:primary.name,date_of_birth:primary.dateOfBirth,height:199,nationality:{name:'Belgium'}};
 const row=(team,id,competition,count)=>({team_id:team.id,team,player_id:sm.id,season_id:id,season:{id,name:'2026/27',league:{name:competition}},details:[{type_id:194,value:{total:count}},{type_id:321,value:{total:8}}]});
 const server=createServer({token:'primary',sportmonksKey:'secondary',clockKey:'',fetcher:async url=>{
  const u=new URL(url),includes=u.searchParams.get('include')||'';
  if(u.hostname==='api.football-data.org')return Response.json(primary);
  if(u.pathname.includes('/search/'))return Response.json({data:[sm]});
  if(includes.includes('statistics.details'))return Response.json({data:{...sm,statistics:[
   row(club,31,'La Liga',4),row(retired,32,'Premier League',5),row(country,33,'Nations League',0)
  ]}});
  return Response.json({data:{...sm,teams:[
   {team_id:club.id,team:club,start:'2018-08-01',end:null,jersey_number:13},
   {team_id:country.id,team:country,start:'2011-10-01',end:null},
   {team_id:retired.id,team:retired,start:'2014-08-01',end:'2018-08-01'}
  ]}});
 }});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const origin='http://127.0.0.1:'+server.address().port+'/api/players/3641';
  const profile=await (await fetch(origin)).json();
  assert.equal(profile.currentTeam.id,'sm-20');
  assert.equal(profile.nationalTeam.name,'Belgium');
  assert.equal(profile.heightCm,199);
  assert.equal(profile.shirtNumber,13);
  const stats=await (await fetch(origin+'/statistics')).json();
  assert.equal(stats.source,'Sportmonks');
  assert.deepEqual(stats.club.map(r=>r.competition),['La Liga','Premier League']);
  assert.equal(stats.national[0].statistics.cleanSheets,0);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
