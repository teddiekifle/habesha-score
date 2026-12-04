import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sportmonksRatings,apiFootballRatings,ratingPhase,retainRatingSnapshot} from '../ratings.mjs';
import {validRating,rankRatings,ratingFor} from '../public/player-ratings.js';
import {createIntegrations} from '../integrations.mjs';
const fixture={id:100,participants:[{id:1,name:'Arsenal',meta:{location:'home'}},{id:2,name:'City',meta:{location:'away'}}],state:{developer_name:'FULL_TIME'},lineups:[{team_id:1,player_id:7,player_name:'A Player',jersey_number:7,type_id:11,details:[{type_id:118,data:{value:7.8}}]},{team_id:2,player_id:8,player_name:'B Player',type_id:12,details:[{type_id:118,data:{value:8.4}}]},{team_id:1,player_id:9,player_name:'Unused',details:[]},{team_id:9,player_id:10,player_name:'Other',details:[{type_id:118,data:{value:10}}]}]};
test('real Sportmonks rating type 118 includes rated substitutes, excludes missing and wrong teams',()=>{
 const r=sportmonksRatings(fixture);assert.deepEqual(r.map(x=>[x.name,x.rating,x.side]),[['B Player',8.4,'away'],['A Player',7.8,'home']]);assert.equal(validRating(null),null);assert.equal(validRating(0),null);assert.equal(validRating('10.1'),null);
});
test('API-Football uses match player games.rating only',()=>{const r=apiFootballRatings({teams:{home:{id:1},away:{id:2}},players:[{team:{id:1,name:'A'},players:[{player:{id:3,name:'P'},statistics:[{games:{rating:'7.4'}}]}]}]});assert.equal(r[0].rating,7.4);assert.equal(r[0].side,'home')});
test('lineup match requires same team and provider identity, or unique exact name',()=>{const r=sportmonksRatings(fixture);assert.equal(ratingFor({providerPlayerId:7,name:'Different'},'home',r,'Sportmonks','Sportmonks'),7.8);assert.equal(ratingFor({providerPlayerId:7,name:'A Player'},'away',r,'Sportmonks','Sportmonks'),null);assert.equal(ratingFor({name:'A Player'},'home',r,'Other','Sportmonks'),7.8);assert.equal(rankRatings([...r,...r]).length,2)});
test('actual halftime and fulltime snapshots are separate; no historical halftime fabrication',()=>{
 const r=sportmonksRatings(fixture);assert.equal(ratingPhase('INPLAY_1ST_HALF'),'first-half');assert.equal(ratingPhase('HT'),'halftime');assert.equal(ratingPhase('FULL_TIME'),'fulltime');
 const first=retainRatingSnapshot(null,r,'first-half','2026-11-30T10:30:00Z');assert.equal(first.firstHalf,null);
 const half=retainRatingSnapshot(first,r,'halftime','2026-11-30T10:45:00Z');assert.equal(half.firstHalf.ratings[0].rating,8.4);
 const full=retainRatingSnapshot(half,[{...r[0],rating:9.1}],'fulltime','2026-11-30T12:00:00Z');assert.equal(full.firstHalf.ratings[0].rating,8.4);assert.equal(full.fullTime.ratings[0].rating,9.1);
 assert.equal(retainRatingSnapshot(null,r,'fulltime').firstHalf,null);
});
test('optional ratings request returns provider-supplied final snapshot without inventing halftime',async()=>{
 const i=createIntegrations({sportmonksKey:'mock',fetcher:async url=>{assert.match(url,/fixtures\/100\?include=participants;state;lineups.player;lineups.details/);return Response.json({data:fixture})}});
 const r=await i.playerRatings({id:'sm-100',fixtureId:100,source:'Sportmonks',status:'FINISHED'});assert.equal(r.ratings.length,2);assert.equal(r.phase,'fulltime');assert.equal(r.firstHalf,null);assert.equal(r.fullTime.ratings[0].rating,8.4);
});

test('background halftime polling retains actual ratings for later full-time views without opening Ratings at halftime',async()=>{
 const now=Date.now(),kickoff=new Date(now-51*60000).toISOString();
 let bulkCalls=0;
 const half={...fixture,state:{developer_name:'HALF_TIME'},lineups:fixture.lineups.map(p=>({...p,details:p.details.map(d=>({...d,data:{value:7}}))}))};
 const afterHalf={...half,id:101,state:{developer_name:'INPLAY_2ND_HALF'}};
 const i=createIntegrations({sportmonksKey:'mock',fetcher:async url=>{
  if(url.includes('/livescores?')){bulkCalls++;return Response.json({data:[half,afterHalf]})}
  const matchId=Number(new URL(url).pathname.split('/').at(-1));
  return Response.json({data:{...fixture,id:matchId}});
 }});
 await i.pollHalftimeRatings(now);
 assert.equal(bulkCalls,0);
 i.trackRatingsMatches([{id:'sm-100',utcDate:kickoff,status:'IN_PLAY'}]);
 await i.pollHalftimeRatings(now);
 await i.pollHalftimeRatings(now+30000);
 assert.equal(bulkCalls,1);
 const full=await i.playerRatings({id:'sm-100',fixtureId:100,source:'Sportmonks',status:'FINISHED'});
 assert.equal(full.firstHalf.ratings[0].rating,7);
 assert.equal(full.fullTime.ratings[0].rating,8.4);
 const uncaptured=await i.playerRatings({id:'sm-101',fixtureId:101,source:'Sportmonks',status:'FINISHED'});
 assert.equal(uncaptured.firstHalf,null);
});

test('Sportmonks fetches new final ratings instead of reusing the live cache',async()=>{
 let reads=0;
 const i=createIntegrations({sportmonksKey:'mock',fetcher:async()=>{
  reads++;
  return Response.json({data:reads===1?{...fixture,state:{developer_name:'INPLAY_2ND_HALF'}}:fixture});
 }});
 const match={id:'sm-100',fixtureId:100,source:'Sportmonks',status:'IN_PLAY',live:true};
 assert.equal((await i.playerRatings(match)).fullTime,null);
 const final=await i.playerRatings({...match,status:'FINISHED',live:false});
 assert.equal(reads,2);
 assert.equal(final.fullTime.ratings[0].rating,8.4);
});
