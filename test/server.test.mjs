import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,validDate,normalize} from '../server.mjs';
test('date validation',()=>{assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('bad'),false)});
test('normalizes scores and live state',()=>{const m=normalize({id:1,status:'IN_PLAY',score:{fullTime:{home:2,away:0}}});assert.equal(m.live,true);assert.equal(m.score.home,2)});
async function server(token,fetcher,fn){const s=createServer({token,fetcher});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await fn('http://127.0.0.1:'+s.address().port)}finally{await new Promise(r=>s.close(r))}}
test('missing token and validation, UI',()=>server('',fetch,async base=>{assert.equal((await fetch(base+'/api/matches?date=2026-11-28')).status,503);assert.equal((await fetch(base+'/api/matches?date=x')).status,400);assert.match(await (await fetch(base)).text(),/Habesha Score/);assert.equal((await fetch(base+'/api/unknown')).status,404)}));
test('provider token stays server side and EAT dates filtered',()=>server('test-token',async(url,o)=>{assert.equal(o.headers['X-Auth-Token'],'test-token');return Response.json({matches:[{id:1,utcDate:'2026-11-27T21:30:00Z',status:'FINISHED'},{id:2,utcDate:'2026-11-28T22:00:00Z',status:'TIMED'}]})},async base=>{const r=await fetch(base+'/api/matches?date=2026-11-28');const d=await r.json();assert.deepEqual(d.matches.map(m=>m.id),[1]);assert.ok(!JSON.stringify(d).includes('test-token'))}));
test('upstream rate limits surfaced',()=>server('limit',async()=>new Response('',{status:429}),async base=>{assert.equal((await fetch(base+'/api/matches?date=2026-11-28')).status,429)}));
