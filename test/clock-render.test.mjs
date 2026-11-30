import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {liveMatchClock,syncClockSnapshot} from '../public/match-clock.js';

// Exercise the actual UI function, not just the clock calculation. The minimal
// DOM shim allows this regression to run even without a browser installed.
const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const start=source.indexOf('function clockNode(');
const end=source.indexOf('\nconst name=',start);
assert.ok(start>=0&&end>start);
const renderSource=source.slice(start,end);
function renderer(){
 const clockSnapshots=new Map(),clockMatches=new Map();
 const isLive=m=>m.category==='live';
 const context={clockSnapshots,clockMatches,isLive,syncClockSnapshot,
  status:m=>m.status,e:(tag,textContent,cls)=>({tag,textContent,cls,dataset:{},classList:{toggle(){}}}),
  displayClock:m=>liveMatchClock(m,Date.now(),clockSnapshots.get(String(m.id))),
  translateText:v=>v,clockTitle:v=>v?.label||''};
 const render=vm.runInNewContext(renderSource+'\nclockNode',context);
 return {render,clockSnapshots,clockMatches};
}
test('mixed live, finished, upcoming and pending match rows render without an undefined state',()=>{
 const {render,clockSnapshots,clockMatches}=renderer();
 const rows=[{id:1,category:'live',status:'IN_PLAY',minute:28},{id:2,category:'finished',status:'FINISHED'},{id:3,category:'upcoming',status:'TIMED'},{id:4,category:'pending',status:'TIMED'}];
 for(const m of rows){const n=render('small',m,'status');assert.equal(n.dataset.matchClock,m.category==='live'?String(m.id):undefined);}
 assert.equal(clockSnapshots.size,1);assert.equal(clockMatches.size,1);
});
test('live to finished transition removes both clock tracking entries',()=>{
 const {render,clockSnapshots,clockMatches}=renderer();
 render('small',{id:1,category:'live',status:'IN_PLAY',minute:90},'status');
 assert.equal(clockSnapshots.has('1'),true);assert.equal(clockMatches.has('1'),true);
 const n=render('small',{id:1,category:'finished',status:'FINISHED'},'status');
 assert.equal(n.textContent,'FINISHED');assert.equal(n.dataset.matchClock,undefined);
 assert.equal(clockSnapshots.size,0);assert.equal(clockMatches.size,0);
});
