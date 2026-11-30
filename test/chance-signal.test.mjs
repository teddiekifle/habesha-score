import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chanceCounters,observeChance,matchChanceSignal,CHANCE_TTL} from '../public/chance-signal.js';
import {createIntegrations} from '../integrations.mjs';
const counts=(h,a,hd=3,ad=4)=>({home:{bigChance:h,dangerousAttack:hd},away:{bigChance:a,dangerousAttack:ad}});
const match={id:'sm-101',utcDate:'2026-11-30T20:00:00Z',home:{name:'Arsenal'},away:{name:'Manchester City'},status:'IN_PLAY',score:{home:0,away:0},counts:counts(1,0)};
const base=observeChance(null,match,1000);
test('initial provider snapshot never replays earlier chances',()=>assert.deepEqual(base.signals,[]));
test('new big chance glows on only the correct side and outranks dangerous attack',()=>{
 const s=observeChance(base,{...match,counts:counts(2,0,4,4)},31000);
 assert.deepEqual(s.signals,[{side:'home',type:'bigChance',observedAt:31000,expiresAt:31000+CHANCE_TTL}]);
 assert.equal(observeChance(s,{...match,counts:counts(2,0,4,4)},61000).signals.length,0);
});
test('dangerous attack is distinct from big chance and unknown totals are not treated as zero',()=>{
 const s=observeChance(base,{...match,counts:counts(1,0,3,5)},31000);assert.equal(s.signals[0].side,'away');assert.equal(s.signals[0].type,'dangerousAttack');
 const unknown=observeChance(null,{...match,counts:counts(null,null)},1000);
 assert.equal(observeChance(unknown,{...match,counts:counts(2,1)},31000).signals.length,0);
});
test('corrected counters, score changes, breaks, finish and stale snapshots do not trigger',()=>{
 for(const m of [{...match,counts:counts(0,0,4,4)},{...match,counts:counts(2,0),score:{home:1,away:0}},{...match,counts:counts(2,0),status:'PAUSED'},{...match,counts:counts(2,0),status:'FINISHED'}])assert.equal(observeChance(base,m,31000).signals.length,0);
 assert.equal(observeChance(base,{...match,counts:counts(2,0)},100000).signals.length,0);
});
test('matching providers requires identical teams, close kickoffs and current score; expiry enforced',()=>{
 const state=observeChance(base,{...match,counts:counts(2,0)},31000);
 const row={...match,signals:state.signals};const primary={...match,id:560654,home:{name:'Arsenal FC'},away:{name:'Manchester City FC'}};
 assert.equal(matchChanceSignal(primary,[row],'home',32000).type,'bigChance');assert.equal(matchChanceSignal(primary,[row],'away',32000),null);
 assert.equal(matchChanceSignal(primary,[row], 'home',52000),null);
 assert.equal(matchChanceSignal({...primary,score:{home:1,away:0}},[row],'home',32000),null);
 assert.equal(matchChanceSignal(primary,[row,{...row,id:'sm-102'}],'home',32000),null);
});
test('Sportmonks fixture statistics map only identified participant and documented types',()=>{
 const f={participants:[{id:1,meta:{location:'home'}},{id:2,meta:{location:'away'}}],statistics:[{participant_id:1,type:{developer_name:'BIG_CHANCES_CREATED'},data:{value:2}},{participant_id:2,type_id:44,data:{value:17}},{participant_id:1,type:{code:'big-chances-missed'},data:{value:99}}]};
 assert.deepEqual(chanceCounters(f),{home:{bigChance:2,dangerousAttack:null},away:{bigChance:null,dangerousAttack:17}});
});
test('one shared Sportmonks in-play request is cached; initial data is baseline only',async()=>{
 let requests=0;
 const fixture={id:101,starting_at_timestamp:Date.parse(match.utcDate)/1000,state:{developer_name:'INPLAY_1ST_HALF'},participants:[{id:1,name:'Arsenal',meta:{location:'home'}},{id:2,name:'Manchester City',meta:{location:'away'}}],scores:[{description:'CURRENT',score:{participant:'home',goals:0}},{description:'CURRENT',score:{participant:'away',goals:0}}],statistics:[{participant_id:1,type:{code:'big-chances-created'},data:{value:2}}]};
 const i=createIntegrations({sportmonksKey:'mock',fetcher:async(url)=>{requests++;assert.match(url,/livescores\/inplay\?include=participants;state;scores;statistics.type/);return Response.json({data:[fixture]})}});
 const a=await i.liveChances(),b=await i.liveChances();assert.equal(a.available,true);assert.equal(a.rows[0].id,'sm-101');assert.deepEqual(a.rows[0].signals,[]);assert.deepEqual(b.rows[0].signals,[]);assert.equal(requests,1);
 assert.equal((await createIntegrations({}).liveChances()).available,false);
});
