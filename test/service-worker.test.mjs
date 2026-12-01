import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createServer} from '../server.mjs';
const source=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const release=source.match(/const CACHE='([^']+)'/)[1];
function worker({previous=[],wrongVersion=false}={}){
 const handlers={},writes=[],deleted=[],navigated=[],calls={skip:0,claim:0,update:0};
 const self={location:{origin:'https://example.test'},registration:{update:async()=>calls.update++},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>calls.skip++,clients:{claim:async()=>calls.claim++,matchAll:async()=>[{url:'https://example.test/#competition/PL',navigate:async url=>navigated.push(url)}]}};
 const caches={open:async()=>({put:async(path)=>writes.push(path),match:async()=>null}),keys:async()=>previous,delete:async k=>deleted.push(k)};
 const fetch=async()=>new Response('asset',{headers:{'X-Habesha-App':'1','X-Habesha-Release':wrongVersion?'wrong':release}});
 vm.runInNewContext(source,{self,caches,fetch,URL,Date});
 return {writes,deleted,navigated,calls,run:async(name,request)=>{let promises=[];handlers[name]({request,waitUntil:p=>promises.push(p),respondWith:p=>promises.push(p)});return Promise.all(promises)}}
}
test('complete matched release is cached before activation',async()=>{const w=worker();await w.run('install');assert.ok(w.writes.includes('/table.js'));assert.ok(w.writes.includes('/club-colors.js'));assert.ok(w.writes.includes('/wall-clock.js'));assert.ok(w.writes.includes('/player-ratings.js'));assert.equal(w.calls.skip,1)});
test('mixed release assets are rejected before any shell is cached',async()=>{const w=worker({wrongVersion:true});await assert.rejects(w.run('install'),/release not ready/);assert.equal(w.writes.length,0);assert.equal(w.calls.skip,0)});
test('upgrade removes stale shell and reloads the old page once without changing route',async()=>{const w=worker({previous:['habesha-shell-v22',release,'unrelated']});await w.run('activate');assert.deepEqual(w.deleted,['habesha-shell-v22']);assert.equal(w.calls.claim,1);assert.deepEqual(w.navigated,['https://example.test/#competition/PL']);const fresh=worker({previous:[release]});await fresh.run('activate');assert.deepEqual(fresh.navigated,[])});
test('navigation checks for worker updates but API data bypasses the shell',async()=>{const w=worker();await w.run('fetch',{url:'https://example.test/',method:'GET',mode:'navigate'});assert.equal(w.calls.update,1);await w.run('fetch',{url:'https://example.test/api/standings/PL',method:'GET',mode:'cors'});assert.equal(w.calls.update,1)});
test('server serves identical release identity for every shell module and disables worker HTTP caching',async()=>{
 const server=createServer({token:''});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const origin='http://127.0.0.1:'+server.address().port;for(const path of ['/','/app.js','/table.js','/wall-clock.js','/club-colors.js','/sw.js','/player-ratings.js']){const r=await fetch(origin+path);assert.equal(r.status,200);assert.equal(r.headers.get('x-habesha-release'),release);if(path==='/sw.js')assert.equal(r.headers.get('cache-control'),'no-store')}}finally{await new Promise(r=>server.close(r))}
});
