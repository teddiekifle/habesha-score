import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyClubFacts} from '../club-facts.mjs';
const t={id:66,name:'Manchester United FC',coach:{name:'Michael Carrick',contract:{start:'2026-01-13'}},venue:'Old Trafford'};
test('superseded coach never replaces dated official appointment',()=>{const d=applyClubFacts(t,new Date('2026-11-30'));assert.equal(d.coach.name,'Mauricio Pochettino');assert.equal(d.coachVerification.effectiveFrom,'2026-11-18');assert.match(d.coachVerification.sourceUrl,/manutd\.com/);assert.equal(d.coach.contract,undefined);assert.equal(d.venue,'Old Trafford');assert.equal(t.coach.name,'Michael Carrick')});
test('correction is scoped to the right team and effective date',()=>{assert.equal(applyClubFacts(t,new Date('2026-11-17')).coach.name,'Michael Carrick');assert.equal(applyClubFacts({...t,id:999},new Date('2026-11-30')).coach.name,'Michael Carrick')});
test('potential subsequent appointment is flagged instead of asserted',()=>{const d=applyClubFacts({...t,coach:{name:'Different coach'}},new Date('2026-12-01'));assert.equal(d.coachVerification.status,'conflicting');assert.equal(d.coachVerification.lastVerified,'Mauricio Pochettino')});
