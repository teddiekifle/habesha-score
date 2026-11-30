import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatWallClock} from '../public/wall-clock.js';
test('kickoff clock uses conventional 12-hour East Africa Time with AM and PM',()=>{
 assert.equal(formatWallClock('2026-11-30T17:30:00Z'),'8:30 PM');
 assert.equal(formatWallClock('2026-11-30T04:05:00Z'),'7:05 AM');
 assert.equal(formatWallClock('2026-11-30T09:00:00Z'),'12:00 PM');
 assert.equal(formatWallClock('2026-11-30T21:00:00Z'),'12:00 AM');
});
test('Amharic clock uses localized periods and stays in EAT',()=>{
 assert.equal(formatWallClock('2026-11-30T17:30:00Z','am'),'8:30 ከሰዓት');
 assert.match(formatWallClock('2026-11-30T04:05:00Z','am'),/^7:05 /);
 assert.equal(formatWallClock(null),'–');
 assert.equal(formatWallClock('invalid'),'–');
});
