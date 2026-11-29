import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveMatchClock} from '../public/match-clock.js';
const t=Date.parse('2026-11-29T16:30:00Z'),m={category:'live',status:'IN_PLAY',utcDate:new Date(t).toISOString()};
test('estimated clock ticks each second and accounts for halftime',()=>{assert.equal(liveMatchClock(m,t+600000).label,'~10:00');assert.equal(liveMatchClock(m,t+601000).label,'~10:01');assert.equal(liveMatchClock(m,t+50*60000).label,'~HT');assert.equal(liveMatchClock(m,t+75*60000).label,'~60:00');assert.equal(liveMatchClock(m,t+106*60000).label,'~90+')});
test('actual minutes override estimate and non-live games have no clock',()=>{assert.deepEqual(liveMatchClock({...m,providerMinute:63,providerSeconds:24},t+600000),{label:'63:24',estimated:false});assert.equal(liveMatchClock({...m,status:'PAUSED'},t+600000).label,'HT');assert.equal(liveMatchClock({...m,category:'finished'},t+600000),null);assert.equal(liveMatchClock({...m,category:'pending'},t+600000),null);assert.equal(liveMatchClock(m,t+4*3600000).label,'LIVE')});
