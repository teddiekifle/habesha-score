// Safe controlled load benchmark: loopback only, synthetic providers, no production traffic.
import {createServer} from '../server.mjs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
for(const concurrency of [25,100,250]){
 let upstream=0;
 const server=createServer({token:'qa-local',sportsKey:'',rapidKey:'',sportmonksKey:'',serperKey:'',routerKey:'',fetcher:async()=>{upstream++;await new Promise(r=>setTimeout(r,25));return Response.json({matches:[]})}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/matches?date=2026-11-30';
 const start=performance.now();
 try{
  const results=await Promise.all(Array.from({length:concurrency},async()=>{const t=performance.now(),r=await fetch(url);await r.json();return {ms:performance.now()-t,status:r.status}}));
  const duration=performance.now()-start, times=results.map(x=>x.ms).sort((a,b)=>a-b);
  const count=code=>results.filter(x=>x.status===code).length;
  const report={concurrency,ok:count(200),rateLimited:count(429),unexpected:results.filter(x=>![200,429].includes(x.status)).length,upstreamCalls:upstream,p50Ms:+times[Math.ceil(times.length*.5)-1].toFixed(1),p95Ms:+times[Math.ceil(times.length*.95)-1].toFixed(1),durationMs:+duration.toFixed(1)};
  console.log(JSON.stringify(report));
  assert.equal(report.unexpected,0);assert.equal(upstream,1);assert.equal(report.ok,Math.min(180,concurrency));assert.equal(report.rateLimited,Math.max(0,concurrency-180));
 }finally{await new Promise(r=>server.close(r))}
}
