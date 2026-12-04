import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyClubFacts} from '../club-facts.mjs';
const t={id:66,name:'Manchester United FC',coach:{name:'Michael Carrick',contract:{start:'2026-01-13'}},venue:'Old Trafford'};
test('superseded coach never replaces dated official appointment',()=>{const d=applyClubFacts(t,new Date('2026-11-30'));assert.equal(d.coach.name,'Mauricio Pochettino');assert.equal(d.coachVerification.effectiveFrom,'2026-11-18');assert.match(d.coachVerification.sourceUrl,/manutd\.com/);assert.equal(d.coach.contract,undefined);assert.equal(d.venue,'Old Trafford');assert.equal(t.coach.name,'Michael Carrick')});
test('correction is scoped to the right team and effective date',()=>{assert.equal(applyClubFacts(t,new Date('2026-11-17')).coach.name,'Michael Carrick');assert.equal(applyClubFacts({...t,id:999},new Date('2026-11-30')).coach.name,'Michael Carrick')});
test('potential subsequent appointment is flagged instead of asserted',()=>{const d=applyClubFacts({...t,coach:{name:'Different coach'}},new Date('2026-12-01'));assert.equal(d.coachVerification.status,'conflicting');assert.equal(d.coachVerification.lastVerified,'Mauricio Pochettino')});
test('Crystal Palace announcement supersedes stale Pierre Sage record',()=>{const d=applyClubFacts({id:354,name:'Crystal Palace FC',coach:{name:'Pierre Sage'}},new Date('2026-11-30'));assert.equal(d.coach.name,'Thomas Frank');assert.equal(d.coachVerification.status,'official-announcement')});
test('season baseline covers all twenty clubs with identity safeguards',()=>{
 const clubs=[[57,'Arsenal'],[58,'Aston Villa'],[1044,'AFC Bournemouth'],[402,'Brentford'],[397,'Brighton & Hove Albion'],[61,'Chelsea'],[1076,'Coventry City'],[354,'Crystal Palace'],[62,'Everton'],[63,'Fulham'],[322,'Hull City'],[349,'Ipswich Town'],[341,'Leeds United'],[64,'Liverpool'],[65,'Manchester City'],[66,'Manchester United'],[67,'Newcastle United'],[351,'Nottingham Forest'],[71,'Sunderland'],[73,'Tottenham Hotspur']];
 for(const [id,name] of clubs){const d=applyClubFacts({id,name:name+' FC'},new Date('2026-11-30'));assert.ok(['baseline-only','official-announcement'].includes(d.coachVerification.status),name);assert.ok(d.coachVerification.sourceUrl)}
 assert.equal(applyClubFacts({id:57,name:'Unrelated club',coach:{name:'Other'}}).coachVerification.status,'provider-reported');
});
test('baseline agreement tolerates accents but is not a fresh verification',()=>{const d=applyClubFacts({id:397,name:'Brighton & Hove Albion FC',coach:{name:'Fabian Hurzeler'}},new Date('2026-11-30'));assert.equal(d.coachVerification.status,'baseline-agreement');assert.equal(d.coachVerification.verifiedOn,undefined)});
test('baseline disagreement does not silently overwrite provider reports',()=>{const d=applyClubFacts({id:57,name:'Arsenal FC',coach:{name:'Another coach'}},new Date('2026-11-30'));assert.equal(d.coach.name,'Another coach');assert.equal(d.coachVerification.status,'baseline-conflict');assert.equal(d.coachVerification.lastVerified,'Mikel Arteta')});
test('other clubs use honest provider provenance and stale contracts are flagged',()=>{const now=new Date('2026-11-30');assert.equal(applyClubFacts({id:'sm-57',name:'Arsenal'},now).coachVerification.status,'unavailable');assert.equal(applyClubFacts({id:999,name:'Other club',coach:{name:'Coach',contract:{until:'2026-10-01'}}},now).coachVerification.status,'expired-contract');assert.equal(applyClubFacts({id:999,name:'Other club',coach:{name:'Coach'}},now).coachVerification.status,'provider-reported')});

test('Al-Nassr keeps sourced overview facts when providers omit them and dates the coach listing',()=>{
 const team={id:'hl-2501873',name:'Al-Nassr'};
 const fallback=applyClubFacts(team,new Date('2026-12-04'));
 assert.equal(fallback.founded,'1955');
 assert.equal(fallback.venue,'Al Awwal Park');
 assert.equal(fallback.clubColors,'Yellow / Blue');
 assert.equal(fallback.coach.name,'Ange Postecoglou');
 assert.equal(fallback.coachVerification.status,'last-verified');
 assert.equal(fallback.coachVerification.verifiedOn,'2026-12-04');
 const latest=applyClubFacts({...team,coach:{name:'Provider Coach'}},new Date('2026-12-05'));
 assert.equal(latest.coach.name,'Provider Coach');
 assert.equal(applyClubFacts({...team,id:'hl-99'},new Date('2026-12-04')).founded,undefined);
});
