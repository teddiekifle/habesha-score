import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sortFixtures,kickoffGroups} from '../public/fixture-order.js';
const items=[{id:1,utcDate:'2026-11-30T19:00:00Z',competition:{name:'A'}},{id:2,utcDate:'2026-11-30T14:00:00Z',competition:{name:'B'}},{id:3,utcDate:'2026-11-30T14:00:00Z',competition:{name:'A'}},{id:4,utcDate:'2026-11-29T22:00:00Z',competition:{name:'C'}},{id:5,utcDate:null}];
test('merged fixtures are chronologically sorted with deterministic ties',()=>{assert.deepEqual(sortFixtures(items).map(x=>x.id),[4,3,2,1,5]);assert.equal(items[0].id,1)});
test('kickoff groups prevent later matches from appearing before earlier ones',()=>{assert.deepEqual(kickoffGroups(items).map(x=>x.fixtures.map(y=>y.id)),[[4],[3,2],[1],[5]])});
test('multiple competitions across multiple days cannot reorder club or followed fixtures',()=>{
 const leagueA={name:'Premier League'},leagueB={name:'Champions League'};
 const matches=[{id:1,utcDate:'2026-11-30T20:00:00Z',competition:leagueA},{id:2,utcDate:'2026-11-25T20:00:00Z',competition:leagueB},{id:3,utcDate:'2026-11-21T20:00:00Z',competition:leagueA}];
 assert.deepEqual(kickoffGroups(matches).flatMap(x=>x.fixtures.map(m=>m.id)),[3,2,1]);
});
