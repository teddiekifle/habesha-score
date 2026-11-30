import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPlayerQuery,sportmonksPlayer,ratingPlayerReference} from '../public/player-directory.js';
import {createServer} from '../server.mjs';
test('player finder accepts real international names and validates query bounds',()=>{
 assert.equal(validPlayerQuery('  Erling   Haaland  '),'Erling Haaland');assert.equal(validPlayerQuery('Jurriën Timber'),'Jurriën Timber');assert.equal(validPlayerQuery('አቤል ያለው'),'አቤል ያለው');assert.equal(validPlayerQuery('A'),null);assert.equal(validPlayerQuery('..'),null);assert.equal(validPlayerQuery('a'.repeat(61)),null);
});
test('players from ratings and search have provider-scoped identity',()=>{
 const p=sportmonksPlayer({id:12,display_name:'Player Name',nationality:{name:'Norway'},position:{name:'Forward'}});
 assert.equal(p.id,'sm-12');assert.equal(p.name,'Player Name');assert.equal(p.position,'Forward');
 assert.equal(ratingPlayerReference({providerPlayerId:12,name:'Player Name'},'Sportmonks').id,p.id);
 assert.equal(ratingPlayerReference({providerPlayerId:12,name:'Player Name'},'API-Football'),null);
 assert.equal(sportmonksPlayer({id:0,name:'Unknown'}),null);
});
test('player name search and provider-scoped profile use the actual provider response',async()=>{
 let calls=0;const raw={id:12,display_name:'Erling Haaland',nationality:{name:'Norway'},position:{name:'Forward'},date_of_birth:'2000-07-21'};
 const s=createServer({token:'',sportmonksKey:'private-token',fetcher:async(url,opts)=>{calls++;assert.equal(opts.headers.Authorization,'private-token');if(url.includes('/players/search/')){assert.match(url,/players\/search\/Erling%20Haaland/);return Response.json({data:[raw]})}assert.match(url,/players\/12\?/);return Response.json({data:raw})}});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+s.address().port;const result=await(await fetch(base+'/api/players/search?q=Erling%20Haaland')).json();assert.equal(result.available,true);assert.equal(result.players[0].id,'sm-12');assert.ok(!JSON.stringify(result).includes('private-token'));const profile=await(await fetch(base+'/api/players/sm-12')).json();assert.equal(profile.name,'Erling Haaland');assert.equal((await fetch(base+'/api/players/search?q=A')).status,400);assert.equal(calls,2)}
 finally{await new Promise(r=>s.close(r))}
});
