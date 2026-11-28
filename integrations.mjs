// All optional providers are called server-side, on demand. No credentials leave the server.
const err=(message,status=503)=>Object.assign(new Error(message),{status});
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|ac|sc|afc|club|football|calcio|de|the|united football club)\b/g,' ').replace(/[^a-z0-9]/g,'');
const aliases=(team)=>[team?.name,team?.shortName,team?.tla].filter(Boolean).map(norm).filter(x=>x.length>=3);
const sameTeam=(a,b)=>aliases(a).some(x=>aliases(b).some(y=>x===y));
export function findFixture(match,fixtures){
  const candidates=fixtures.filter(x=>Math.abs(Date.parse(x.fixture?.date)-Date.parse(match.utcDate))<=2*3600000&&sameTeam(match.home,x.teams?.home)&&sameTeam(match.away,x.teams?.away));
  return candidates.length===1?candidates[0]:null;
}
export function mapRich(f){
  const home=f.teams?.home?.id,away=f.teams?.away?.id;
  const stats=id=>Object.fromEntries((f.statistics?.find(x=>x.team?.id===id)?.statistics||[]).filter(x=>x.value!=null).map(x=>[x.type,x.value]));
  const lineup=id=>f.lineups?.find(x=>x.team?.id===id);
  const players=id=>(lineup(id)?.startXI||[]).map(({player:p})=>({name:p.name,shirtNumber:p.number,position:p.pos,grid:p.grid,photo:p.id?'https://media.api-sports.io/football/players/'+p.id+'.png':null,providerPlayerId:p.id}));
  return {source:'API-Football',fixtureId:f.fixture?.id,statistics:{home:stats(home),away:stats(away)},lineups:{home:players(home),away:players(away)},formations:{home:lineup(home)?.formation,away:lineup(away)?.formation},events:(f.events||[]).map(x=>({minute:x.time?.elapsed,extra:x.time?.extra,team:x.team?.name,player:x.player?.name,type:x.type,detail:x.detail,assist:x.assist?.name})),substitutes:{home:(lineup(home)?.substitutes||[]).map(x=>x.player),away:(lineup(away)?.substitutes||[]).map(x=>x.player)}};
}
export function createIntegrations({sportsKey,serperKey,routerKey,fetcher=fetch}){
  const cache=new Map(),pending=new Map(),usage=new Map();
  const configured={sports:!!sportsKey,news:!!serperKey,ai:!!routerKey};
  function reserve(provider,max){const day=new Date().toISOString().slice(0,10);const k=provider+'|'+day;const n=usage.get(k)||0;if(n>=max)throw err('Daily '+provider+' request budget reached. Try again tomorrow.',429);usage.set(k,n+1)}
  async function request(provider,key,ttl,max,url,options){
    const k=provider+'|'+key,hit=cache.get(k);if(hit&&Date.now()-hit.at<ttl)return hit.value;if(pending.has(k))return pending.get(k);
    const job=(async()=>{reserve(provider,max);const r=await fetcher(url,{...options,signal:AbortSignal.timeout(20000)});if(!r.ok)throw err(provider+' service unavailable ('+r.status+').',r.status===429?429:502);const d=await r.json();if(d.errors&&(Array.isArray(d.errors)?d.errors.length:Object.keys(d.errors).length))throw err(provider+' returned a coverage, account or quota restriction.',502);if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(k,{at:Date.now(),value:d});return d})();
    pending.set(k,job);try{return await job}finally{pending.delete(k)}
  }
  const sports=(path,ttl)=>{if(!sportsKey)throw err('Add API_FOOTBALL_KEY on Render to enable detailed match data.');return request('API-Football',path,ttl,80,'https://v3.football.api-sports.io/'+path,{headers:{'x-apisports-key':sportsKey}})};
  async function details(m){
    const date=new Date(m.utcDate).toISOString().slice(0,10);
    const list=await sports('fixtures?date='+date,3600000);
    const f=findFixture(m,list.response||[]);if(!f)throw err('No unambiguous matching fixture in API-Football. Season or league coverage may be restricted.',404);
    const d=await sports('fixtures?id='+f.fixture.id,m.live?300000:3600000);
    if(!d.response?.length)throw err('Detailed match data not available.',404);
    return mapRich(d.response[0]);
  }
  async function news(query='football news'){
    if(!serperKey)throw err('Add SERPER_API_KEY on Render to enable news.');
    const d=await request('Serper',query,1800000,20,'https://google.serper.dev/news',{method:'POST',headers:{'X-API-KEY':serperKey,'Content-Type':'application/json'},body:JSON.stringify({q:query,num:12,hl:'en'})});
    return {articles:(d.news||[]).filter(x=>typeof x.link==='string'&&/^https?:\/\//i.test(x.link)).map(x=>({title:x.title,link:x.link,snippet:x.snippet,source:x.source,date:x.date,imageUrl:x.imageUrl}))};
  }
  async function preview(m,lang){
    if(!routerKey)throw err('Add OPENROUTER_API_KEY on Render to enable AI analysis.');
    const facts={competition:m.competition?.name,home:m.home?.name,away:m.away?.name,kickoff:m.utcDate,status:m.status,score:m.score,venue:m.venue};
    const d=await request('OpenRouter',m.id+'|'+lang+'|'+m.status+'|'+JSON.stringify(m.score),3600000,25,'https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+routerKey,'Content-Type':'application/json','X-Title':'Habesha Score'},body:JSON.stringify({model:'openrouter/free',max_tokens:500,messages:[{role:'system',content:'Write a concise football match preview or recap in '+(lang==='am'?'Amharic':'English')+'. Use only supplied facts and clearly label analysis. Never invent form, injuries, statistics, quotes, or results. Do not give betting advice.'},{role:'user',content:JSON.stringify(facts)}]})});
    const text=d.choices?.[0]?.message?.content;if(typeof text!=='string'||!text.trim())throw err('AI preview unavailable.',502);return {text,source:'AI-generated using match facts'};
  }
  return {configured,details,news,preview};
}
