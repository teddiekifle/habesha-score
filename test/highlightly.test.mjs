import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hlMatch,hlLineups,hlRatings,createHighlightly} from '../highlightly.mjs';
import {createIntegrations,findFixture,mergeFeeds} from '../integrations.mjs';
import {createServer} from '../server.mjs';
const date='2026-11-30T19:45:00.000Z';
const home={id:101,name:'Cagliari'},away={id:102,name:'Milan'},league={id:11,name:'Serie A',season:2026},country={name:'Italy',code:'IT'};
const fixture={id:42,date,country,homeTeam:home,awayTeam:away,league,state:{description:'Second half',clock:85,score:{current:'1 - 2'}},events:[{type:'Goal',time:'45+2',player:'Example Player',team:away}],statistics:[{team:home,statistics:[{displayName:'Shots',value:5}]},{team:away,statistics:[{displayName:'Shots',value:8}]}]};
const rows=(offset)=>[1,4,3,3].map((n,i)=>Array.from({length:n},(_,j)=>({id:offset+i*10+j,number:offset+i*10+j,name:'Player '+(offset+i*10+j),position:i===0?'Goalkeeper':'Midfielder'})));
const lineup={homeTeam:{...home,formation:'4-3-3',initialLineup:rows(1),substitutes:[]},awayTeam:{...away,formation:'4-3-3',initialLineup:rows(101),substitutes:[]}};
const response=x=>Response.json(x);
test('Highlightly match normalization preserves real score, phase, clock, statistics and stoppage events',()=>{
 const m=hlMatch(fixture);assert.equal(m.id,'hl-42');assert.equal(m.providerMinute,85);assert.equal(m.status,'IN_PLAY');assert.deepEqual(m.score,{home:1,away:2});
 assert.equal(m.statistics.away.Shots,8);assert.equal(m.events[0].extra,2);
 const scheduled=hlMatch({...fixture,state:{description:'Not started',clock:null,score:{current:null}}});assert.equal(scheduled.live,false);assert.deepEqual(scheduled.score,{});
 assert.equal(hlMatch({...fixture,state:{description:'Finished after extra time'}}).status,'FINISHED');
});
test('Highlightly lineups preserve both teams and pitch rows, reject wrong identities and incomplete elevens',()=>{
 const m=hlMatch(fixture),rich=hlLineups(lineup,m);assert.equal(rich.lineups.home.length,11);assert.equal(rich.lineups.away.length,11);assert.equal(rich.lineups.home[1].grid,'2:1');
 assert.equal(hlLineups({...lineup,homeTeam:{...lineup.homeTeam,id:999}},m),null);
 assert.equal(hlLineups({...lineup,homeTeam:{...lineup.homeTeam,initialLineup:[]}},m),null);
});
test('Highlightly uses actual player match ratings, rejects absent or invalid values',()=>{
 const m=hlMatch(fixture),r=hlRatings([{team:home,players:[{id:5,name:'Actual Player',matchRating:'7.8',minutesPlayed:85},{id:6,name:'Unused',matchRating:'9',minutesPlayed:0},{id:7,name:'Invalid',matchRating:'11',minutesPlayed:10}]}],m);
 assert.equal(r.length,1);assert.equal(r[0].rating,7.8);assert.equal(r[0].providerPlayerId,5);
});
test('Highlightly discovers priority countries, merges a primary fixture without duplicate scores, and authenticates server-side',async()=>{
 let calls=0;const i=createIntegrations({highlightlyKey:'private-hl-test',fetcher:async (url,o)=>{
  calls++;assert.equal(o.headers['x-rapidapi-key'],'private-hl-test');assert.match(url,/^https:\/\/soccer\.highlightly\.net\//);
  const u=new URL(url);if(u.pathname==='/leagues')return response({data:[{...league,country,seasons:[{season:2026}]}],pagination:{totalCount:1}});
  if(u.pathname==='/matches')return response({data:[fixture],pagination:{totalCount:1}});
  if(u.pathname==='/matches/42')return response(fixture);
  if(u.pathname==='/lineups/42')return response(lineup);
  return response([]);
 }});
 assert.equal(i.configured.highlightly,true);assert.equal((await i.secondaryLeagues()).competitions[0].id,'hl-11');
 const m=(await i.secondaryMatches('2026-11-30')).matches[0];assert.equal(m.home.id,'hl-101');assert.equal(mergeFeeds([{...m,id:1}],[m]).length,1);
 const detail=await i.secondaryDetail('hl-42','rich');assert.equal(detail.lineups.home.length,11);assert.equal(detail.statistics.home.Shots,5);
 const ordinary=await i.details({...m,id:123,home:{name:'Cagliari'},away:{name:'Milan'}});assert.equal(ordinary.lineups.away.length,11);assert.equal(ordinary.id,undefined);assert.ok(!JSON.stringify(detail).includes('private-hl-test'));
 assert.ok(calls<12);
});
test('Highlightly league and player API routes expose namespaced IDs without leaking the key',async()=>{
 const s=createServer({token:'',sportsKey:'',sportmonksKey:'',clockKey:'',highlightlyKey:'private-hl',fetcher:async(url)=>{
  if(url.endsWith('/players/5'))return response({id:5,name:'Example Player',profile:{position:{main:'Forward'},citizenship:'Ethiopia'}});
  if(url.endsWith('/matches/42'))return response(fixture);
  return response({data:[]});
 }});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));try{
 const base='http://127.0.0.1:'+s.address().port;
 const status=await(await fetch(base+'/api/status')).json();assert.equal(status.integrations.highlightly,true);assert.ok(!JSON.stringify(status).includes('private-hl'));
 const detail=await(await fetch(base+'/api/matches/hl-42')).json();assert.equal(detail.id,'hl-42');assert.equal(detail.score.away,2);
 const p=await(await fetch(base+'/api/players/hl-5')).json();assert.equal(p.id,'hl-5');assert.equal(p.nationality,'Ethiopia');
 }finally{await new Promise(r=>s.close(r))}
});
test('Highlightly endpoints accept documented top-level arrays and wrapped objects',async()=>{
 const i=createIntegrations({highlightlyKey:'mock',fetcher:async url=>{
  if(url.includes('/leagues/'))return Response.json([{id:11,name:'Serie A',country,seasons:[{season:new Date().getUTCFullYear()}]}]);
  if(url.includes('/standings?'))return Response.json([{groups:[{name:'Serie A',standings:[{team:home,position:1,points:21,total:{games:7,wins:7,draws:0,loses:0,scoredGoals:19,receivedGoals:7}}]}]}]);
  return Response.json([]);
 }});
 const d=await i.secondaryCompetition('hl-11','standings');assert.equal(d.standings[0].table[0].points,21);
});
