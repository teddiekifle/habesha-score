import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchLiveClock,createLiveClockFeed,mapDataSportsLineups,mapDataSportsEvents,mapDataSportsStatistics} from '../live-clock-feed.mjs';
import {liveMatchClock} from '../public/match-clock.js';
import {createServer} from '../server.mjs';
const t=Date.parse('2026-11-30T19:15:00Z');
const kickoff=new Date(t-105*60000).toISOString();
const m={id:1,status:'IN_PLAY',category:'live',live:true,utcDate:kickoff,home:{name:'Lecce'},away:{name:'Atalanta'},area:{name:'Italy'},score:{home:1,away:2}};
const row={sport:'football',startTime:kickoff,home:{name:'US Lecce'},away:{name:'Atalanta BC'},league:{country:{name:'Italy'}},status:{type:'inprogress',phase:'inprogress',period:'period2'},homeScore:{current:1},awayScore:{current:2},clock:{periodStartedAt:new Date(t-40*60000).toISOString(),periodOffsetSeconds:2700,periodEndSeconds:5400,maxExtraSeconds:600}};
test('actual second-half start yields 85:00, not 90:00, and seconds advance',()=>{
 const out=matchLiveClock(m,[row],t);assert.equal(out.clockSource,'DataSportsAPI');assert.equal(liveMatchClock(out,t).label,'85:00');assert.equal(liveMatchClock(out,t+59000).label,'85:59');assert.equal(liveMatchClock(out,t+151000).label,'LIVE');
});
test('authoritative corrected start accepts a corrected clock and stoppage uses provider period',()=>{
 const late={...row,clock:{...row.clock,periodStartedAt:new Date(t-47*60000).toISOString()}};
 assert.equal(liveMatchClock(matchLiveClock(m,[late],t),t).label,'90+2:00');
 assert.equal(liveMatchClock(matchLiveClock(m,[row],t),t).label,'85:00');
});
test('halftime is explicit and stale readings expire; terminal primary matches are untouched',()=>{
 const half={...row,status:{type:'inprogress',phase:'break',period:'period1'},clock:null};
 const out=matchLiveClock(m,[half],t);assert.equal(liveMatchClock(out,t).label,'HT');assert.equal(liveMatchClock(out,t+151000).label,'LIVE');
 const final={...m,status:'FINISHED',live:false,category:'finished'};assert.equal(matchLiveClock(final,[row],t),final);
});
test('wrong, ambiguous, missing, invalid and future clock data cannot overwrite match',()=>{
 for(const rows of [[],[row,row],[{...row,away:{name:'another club'}}],[{...row,league:{country:{name:'Brazil'}}}],[{...row,clock:null}],[{...row,clock:{...row.clock,periodStartedAt:new Date(t+1000).toISOString()}}],[{...row,clock:{...row.clock,maxExtraSeconds:0,periodStartedAt:new Date(t-60*60000).toISOString()}}]])assert.equal(matchLiveClock(m,rows,t),m);
});
test('shared board uses one authenticated request for simultaneous viewers and refreshes after two minutes',async()=>{
 let time=t,calls=0;const feed=createLiveClockFeed({key:'private-key',now:()=>time,fetcher:async(url,opts)=>{calls++;assert.equal(opts.headers.Authorization,'Bearer private-key');assert.equal(url,'https://api.datasportsapi.com/v2/livescores?sport=football');return Response.json({data:[row]})}});
 const results=await Promise.all(Array.from({length:10},()=>feed.enrich([m])));assert.equal(calls,1);assert.ok(results.every(r=>r[0].clockSource==='DataSportsAPI'));assert.ok(!JSON.stringify(results).includes('private-key'));
 time+=119000;await feed.enrich([m]);assert.equal(calls,1);time+=2000;await feed.enrich([m]);assert.equal(calls,2);
});
test('failed or missing key leaves original match available and throttles retries',async()=>{
 let calls=0;const feed=createLiveClockFeed({key:'key',now:()=>t,fetcher:async()=>{calls++;return new Response('',{status:403})}});
 assert.deepEqual(await feed.enrich([m]),[m]);assert.deepEqual(await feed.enrich([m]),[m]);assert.equal(calls,1);
 const disabled=createLiveClockFeed({now:()=>t,fetcher:async()=>{throw Error('never')}});assert.deepEqual(await disabled.enrich([m]),[m]);
});
test('detail endpoint delivers clock with server-only key, without deleting primary data',async()=>{
 const now=Date.now(),utcDate=new Date(now-105*60000).toISOString();
 const raw={id:11,status:'IN_PLAY',utcDate,homeTeam:m.home,awayTeam:m.away,area:m.area,score:{fullTime:m.score},venue:'Stadium'};
 const liveRow={...row,startTime:utcDate,clock:{...row.clock,periodStartedAt:new Date(now-40*60000).toISOString()}};
 const s=createServer({token:'primary-private',clockKey:'clock-private',fetcher:async (url,o)=>url.includes('datasportsapi.com')?Response.json({data:[liveRow]}):Response.json(raw)});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+s.address().port;const status=await(await fetch(base+'/api/status')).json();assert.equal(status.integrations.dataSportsClock,true);const d=await(await fetch(base+'/api/matches/11')).json();assert.equal(d.clockSource,'DataSportsAPI');assert.equal(d.venue,'Stadium');assert.match(liveMatchClock(d).label,/^85:0[0-9]$/);assert.ok(!JSON.stringify(d).includes('clock-private'));}finally{await new Promise(r=>s.close(r))}
});
test('free shared feed stays inside the 100-request daily budget',async()=>{
 let time=t,calls=0;const feed=createLiveClockFeed({key:'key',now:()=>time,fetcher:async()=>{calls++;return Response.json({data:[]})}});
 for(let i=0;i<105;i++){await feed.enrich([{...m,utcDate:new Date(time-60000).toISOString()}]);time+=121000;}
 assert.equal(calls,100);
 time+=86400000;await feed.enrich([{...m,utcDate:new Date(time-60000).toISOString()}]);assert.equal(calls,101);
});

test('confirmed lineup fallback works an hour before kickoff and caches the correct fixture',async()=>{
 const upcoming={...m,status:'TIMED',category:'upcoming',live:false,utcDate:new Date(t+60*60000).toISOString()};
 const match={...row,id:42,startTime:upcoming.utcDate};
 const team=(offset)=>({formation:'4-3-3',players:Array.from({length:12},(_,i)=>({player:{id:offset+i,name:'Player '+(offset+i)},jerseyNumber:String(i+1),substitute:i===11,captain:i===2,position:i===0?'goalkeeper':'midfielder'}))});
 const lineup={confirmed:true,home:team(1),away:team(21)};
 let calls=0;const feed=createLiveClockFeed({key:'private',now:()=>t,fetcher:async (url)=>{
   calls++;
   if(url.includes('/fixtures/summary?')){assert.match(url,/country=IT/);return Response.json({data:[match]})}
   assert.match(url,/fixtures\/42\/lineups$/);return Response.json({data:lineup});
 }});
 const result=await feed.lineups(upcoming);assert.equal(result.lineups.home.length,11);assert.equal(result.lineups.away.length,11);assert.equal(result.substitutes.home.length,1);assert.equal(result.formations.home,'4-3-3');assert.equal(result.lineupSource,'DataSportsAPI');assert.deepEqual(result.lineups.home.filter(p=>p.captain).map(p=>p.providerPlayerId),[3]);
 await feed.lineups(upcoming);assert.equal(calls,2);
 assert.equal(mapDataSportsLineups({...lineup,confirmed:false}),null);
 assert.equal(mapDataSportsLineups({...lineup,home:{players:[]}}),null);
});

test('DataSportsAPI goal timeline preserves actual minute, scorer and side and excludes rescinded incidents',()=>{
 const events=mapDataSportsEvents([{type:'goal',detail:'regular',side:'away',minute:18,playerName:'Milan scorer',assists:[{name:'Assist'}]},{type:'goal',side:'away',minute:21,rescinded:true},{type:'card',detail:'yellow',side:'home',minute:45,addedMinute:2,player:{name:'Home player'}},{type:'substitution',side:'home',minute:70,playerIn:{name:'New player'},playerOut:{name:'Previous player'}}],m);
 assert.equal(events.length,3);assert.equal(events[0].minute,18);assert.equal(events[0].team,'Atalanta');assert.equal(events[0].player,'Milan scorer');assert.equal(events[0].type,'Goal');assert.equal(events[1].extra,2);assert.equal(events[2].detail,'For Previous player');
 assert.deepEqual(mapDataSportsEvents([],m),[]);
});
test('DataSportsAPI statistics map match totals without inventing missing half or ratio data',()=>{
 const x=mapDataSportsStatistics({periods:[{period:'period1',groups:[]},{period:'all',groups:[{items:[{key:'ballPossession',name:'Ball possession',kind:'value',home:{value:44},away:{value:56}},{key:'totalShots',name:'Shots',kind:'value',home:{value:3},away:{value:8}},{name:'Pass ratio',kind:'ratio',home:{value:10},away:{value:20}},{name:'Unavailable',home:{value:null},away:{value:2}}]}]}]});
 assert.deepEqual(x,{home:{'Ball possession':'44%',Shots:3},away:{'Ball possession':'56%',Shots:8}});
 assert.equal(mapDataSportsStatistics({periods:[{period:'period1',groups:[]}]}),null);
});
test('primary match rich event endpoint supplies real DataSportsAPI events even when all other providers lack coverage',async()=>{
 const now=Date.now(),utcDate=new Date(now-30*60000).toISOString();
 const raw={id:111,status:'IN_PLAY',utcDate,homeTeam:{name:'Cagliari Calcio'},awayTeam:{name:'AC Milan'},area:{name:'Italy'},score:{fullTime:{home:0,away:1}}};
 const match={id:77,sport:'football',startTime:utcDate,home:{name:'Cagliari'},away:{name:'Milan'},league:{country:{name:'Italy'}}};
 let eventsCalls=0,statsCalls=0,lineupCalls=0;
 const s=createServer({token:'primary',sportmonksKey:'',sportsKey:'',rapidKey:'',highlightlyKey:'',clockKey:'clock',fetcher:async(url)=>{
   if(url.includes('football-data.org'))return Response.json(raw);
   if(url.includes('/fixtures/summary'))return Response.json({data:[match]});
   if(url.endsWith('/77/events')){eventsCalls++;return Response.json({data:[{type:'goal',detail:'regular',side:'away',minute:18,playerName:'Actual scorer'}]})}
   if(url.endsWith('/77/statistics'))statsCalls++;
   if(url.endsWith('/77/lineups'))lineupCalls++;
   return Response.json({data:[]});
 }});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+s.address().port;const get=()=>fetch(base+'/api/matches/111/rich?view=events').then(r=>r.json());const a=await get(),b=await get();assert.equal(a.eventsSource,'DataSportsAPI');assert.equal(a.events[0].player,'Actual scorer');assert.equal(a.events[0].minute,18);assert.equal(a.coverageWarning,null);assert.deepEqual(a.events,b.events);assert.equal(eventsCalls,1);assert.equal(statsCalls,0);assert.equal(lineupCalls,0);}finally{await new Promise(r=>s.close(r))}
});

test('DataSportsAPI final ratings bypass cached lineups and require a confirmed finished fixture',async()=>{
 const now=Date.parse('2026-12-04T20:30:00Z');
 const date='2026-12-04T18:30:00Z',home={id:2,name:'Test Home'},away={id:3,name:'Test Away'};
 const match={id:'ds-47',utcDate:date,status:'FINISHED',home,away};
 let lineupReads=0,status='finished';
 const feed=createLiveClockFeed({key:'test',now:()=>now,fetcher:async url=>{
  if(!url.endsWith('/lineups'))return Response.json({data:{id:47,sport:'football',startTime:date,status:{type:status},home,away}});
  lineupReads++;
  const team=offset=>({formation:'4-3-3',players:Array.from({length:11},(_,i)=>({
   player:{id:offset+i,name:'Player '+(offset+i)},substitute:false,avgRating:9.5,
   rating:lineupReads>1&&i!==1?7.6:null,statistics:{minutesPlayed:i===2?0:90}
  }))});
  return Response.json({data:{confirmed:true,home:team(100),away:team(200)}});
 }});
 assert.ok(await feed.lineups({...match,status:'TIMED'}));
 assert.equal(await feed.finalRatings({...match,status:'IN_PLAY'}),null);
 const final=await feed.finalRatings(match);
 assert.equal(lineupReads,2);
 assert.equal(final.ratings.length,18);
 assert.ok(final.ratings.every(p=>p.rating===7.6));
 status='inprogress';
 const other={...match,id:'ds-48'};
 assert.equal(await feed.finalRatings(other),null);
});
