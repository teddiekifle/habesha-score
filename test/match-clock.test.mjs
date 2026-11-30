import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveMatchClock,syncClockSnapshot} from '../public/match-clock.js';
const t=Date.parse('2026-11-29T16:30:00Z'),m={category:'live',status:'IN_PLAY',utcDate:new Date(t).toISOString()};
test('kickoff time never manufactures live minutes, halftime or stoppage time',()=>{
 for(const elapsed of [0,12,45,50,75,100,105,110,240])assert.deepEqual(liveMatchClock(m,t+elapsed*60000),{label:'LIVE',estimated:false,unavailable:true});
});
test('actual minutes and seconds display exactly as reported, without fake precision',()=>{
 assert.deepEqual(liveMatchClock({...m,providerMinute:63,providerSeconds:24},t),{label:'63:24',estimated:false});
 assert.equal(liveMatchClock({...m,minute:85},t).label,'85′');
 assert.equal(liveMatchClock({...m,providerMinute:90,providerExtra:3},t).label,'90+3′');
 assert.equal(liveMatchClock({...m,providerMinute:90,providerExtra:3,providerSeconds:24},t).label,'90+3:24');
});
test('same snapshot cannot advance the minute with wall-clock elapsed time',()=>{
 const report={...m,providerMinute:85,providerSeconds:24},first=syncClockSnapshot(report,null,t);
 const repeated=syncClockSnapshot(report,first,t+60000);assert.equal(repeated.at,first.at);
 assert.equal(liveMatchClock(report,t+70000,repeated).label,'85:24');
 assert.equal(liveMatchClock(report,t+181000,repeated).label,'LIVE');
});
test('corrected provider reading 85 replaces incorrect 90 immediately',()=>{
 const old={...m,providerMinute:90,providerSeconds:0},prior=syncClockSnapshot(old,null,t);
 assert.equal(liveMatchClock(old,t,prior).label,'90:00');
 const corrected={...m,providerMinute:85,providerSeconds:0},next=syncClockSnapshot(corrected,prior,t+1000);
 assert.equal(next.at,t+1000);assert.equal(liveMatchClock(corrected,t+1000,next).label,'85:00');
 assert.equal(liveMatchClock(corrected,t+60000,next).label,'85:00');
});
test('halftime, penalties, extra time and finished status are provider-driven',()=>{
 assert.equal(liveMatchClock({...m,status:'PAUSED'},t).label,'HT');
 assert.equal(liveMatchClock({...m,providerPhase:'HT'},t).label,'HT');
 assert.equal(liveMatchClock({...m,status:'PENALTY_SHOOTOUT'},t).label,'PEN');
 assert.equal(liveMatchClock({...m,status:'EXTRA_TIME'},t).label,'ET');
 assert.equal(liveMatchClock({...m,category:'finished'},t),null);
 assert.equal(liveMatchClock({...m,category:'pending'},t),null);
 assert.equal(syncClockSnapshot({...m,status:'PAUSED',minute:45},null,t),null);
});
test('invalid provider minute and seconds do not become fabricated times',()=>{
 assert.equal(liveMatchClock({...m,providerMinute:-1},t).label,'LIVE');
 assert.equal(liveMatchClock({...m,providerMinute:999},t).label,'LIVE');
 assert.equal(liveMatchClock({...m,providerMinute:85,providerSeconds:70},t).label,'85′');
});

test('Sportmonks ticking snapshot advances every second, expires, and accepts provider correction',()=>{
 const report={...m,source:'Sportmonks',providerMinute:86,providerSeconds:19,providerTicking:true,providerPhase:'2',providerPeriodEnd:90,providerObservedAt:t};
 const first=syncClockSnapshot(report,null,t);
 assert.equal(liveMatchClock(report,t+1000,first).label,'86:20');
 assert.equal(liveMatchClock(report,t+61000,first).label,'87:20');
 const repeated=syncClockSnapshot({...report,providerObservedAt:t+60000},first,t+60000);
 assert.equal(repeated.at,t);
 assert.equal(liveMatchClock(report,t+91000,repeated).label,'LIVE');
 const corrected={...report,providerMinute:85,providerSeconds:10,providerObservedAt:t+65000};
 const next=syncClockSnapshot(corrected,first,t+65000);
 assert.equal(liveMatchClock(corrected,t+66000,next).label,'85:11');
 const added={...report,providerMinute:90,providerSeconds:5};
 assert.equal(liveMatchClock(added,t+1000,syncClockSnapshot(added,null,t)).label,'90+0:06');
 assert.equal(liveMatchClock({...report,status:'PAUSED'},t+1000,first).label,'HT');
 assert.equal(liveMatchClock({...report,status:'FINISHED',category:'finished'},t+1000,first),null);
});
