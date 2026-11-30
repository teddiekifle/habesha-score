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
  return {source:'API-Football',fixtureId:f.fixture?.id,venue:f.fixture?.venue?.name??null,providerMinute:Number.isFinite(f.fixture?.status?.elapsed)?f.fixture.status.elapsed:null,providerExtra:f.fixture?.status?.extra??null,providerPhase:f.fixture?.status?.short??null,statistics:{home:stats(home),away:stats(away)},lineups:{home:players(home),away:players(away)},formations:{home:lineup(home)?.formation,away:lineup(away)?.formation},events:(f.events||[]).map(x=>({minute:x.time?.elapsed,extra:x.time?.extra,team:x.team?.name,player:x.player?.name,type:x.type,detail:x.detail,assist:x.assist?.name})),substitutes:{home:(lineup(home)?.substitutes||[]).map(x=>x.player),away:(lineup(away)?.substitutes||[]).map(x=>x.player)}};
}
export function sportmonksCandidate(f){
  const home=f.participants?.find(t=>t.meta?.location==='home'),away=f.participants?.find(t=>t.meta?.location==='away');
  const date=f.starting_at_timestamp?new Date(f.starting_at_timestamp*1000).toISOString():f.starting_at?.replace(' ','T')+'Z';
  return {fixture:{id:f.id,date},teams:{home,away}};
}
export function mapSportmonks(f){
  const candidate=sportmonksCandidate(f),home=candidate.teams.home?.id,away=candidate.teams.away?.id;
  const stats=id=>Object.fromEntries((f.statistics||[]).filter(x=>x.participant_id===id&&x.data?.value!=null&&x.type?.name).map(x=>[x.type.name,x.data.value]));
  const formation=id=>(f.formations||[]).find(x=>x.participant_id===id)?.formation;
  const players=(id,type)=>(f.lineups||[]).filter(x=>x.team_id===id&&x.type_id===type).sort((a,b)=>(a.formation_position??99)-(b.formation_position??99)).map(x=>({name:x.player_name||x.player?.display_name||x.player?.name,shirtNumber:x.jersey_number,position:x.position?.name,photo:x.player?.image_path,providerPlayerId:x.player_id,number:x.jersey_number}));
  const period=(f.periods||[]).find(p=>p.ticking&&p.has_timer!==false&&Number.isFinite(p.minutes));
  return {source:'Sportmonks',fixtureId:f.id,venue:f.venue?.name??null,providerMinute:period?.minutes??null,providerSeconds:period?.seconds??null,providerPhase:period?String(period.type_id):null,statistics:{home:stats(home),away:stats(away)},lineups:{home:players(home,11),away:players(away,11)},formations:{home:formation(home),away:formation(away)},events:(f.events||[]).map(x=>({minute:x.minute,extra:x.extra_minute,team: (f.participants||[]).find(t=>t.id===x.participant_id)?.name,player:x.player_name,type:x.type?.name||'Event',detail:x.info||x.addition||x.type?.name})),substitutes:{home:players(home,12),away:players(away,12)}};
}
function answerText(d){const value=d?.choices?.[0]?.message?.content;if(typeof value==='string')return value.trim();if(Array.isArray(value))return value.filter(x=>x.type==='text'&&typeof x.text==='string').map(x=>x.text).join(' ').trim();return ''}
export function standingsSnapshot(rows=[],asOf=null){
  const lines=['## Latest league standings (provider snapshot)'];
  if(!rows.length)return lines.concat('League standings unavailable.').join('\n\n');
  lines.push('These are the standings returned by the provider'+(asOf?' when retrieved '+asOf.slice(0,10)+' UTC':' at the time of retrieval')+'. They are not a verified pre-kickoff table, and may already include the result of this match.');
  for(const t of rows)lines.push(t.team+': position '+(t.position??'–')+', '+(t.points??'–')+' points from '+(t.played??'–')+' games, goal difference '+(t.goalDifference??'–')+'.');
  if(rows.length===2&&rows.every(t=>Number.isFinite(t.points))){const [a,b]=[...rows].sort((x,y)=>y.points-x.points);lines.push(a.points===b.points?'Both teams have the same number of points in this snapshot.':a.team+' has '+(a.points-b.points)+' more points than '+b.team+' in this snapshot.')}
  return lines.join('\n\n');
}
export function factualReport(f){
  const lines=['## Match overview',f.home+' vs '+f.away+' · '+(f.competition||'Football'), 'Status: '+(f.status||'Not reported')+(Number.isFinite(f.score?.home)&&Number.isFinite(f.score?.away)?' · Score: '+f.score.home+'–'+f.score.away:' · Score not reported')+'.'];
  if(Number.isFinite(f.halfTime?.home)&&Number.isFinite(f.halfTime?.away))lines.push('Half-time: '+f.halfTime.home+'–'+f.halfTime.away+'.');
  if(f.venue)lines.push('Venue: '+f.venue+'.');
  if(f.events?.length){lines.push('## Recorded match events');for(const x of f.events)lines.push((x.minute!=null?x.minute+(x.extra?'+'+x.extra:'')+'′ · ':'')+[x.type,x.player,x.team,x.detail].filter(Boolean).join(' · '));}else if(f.goals?.length){lines.push('## Recorded goals');for(const x of f.goals)lines.push([x.minute!=null?x.minute+'′':null,x.player,x.team].filter(Boolean).join(' · '));}
  lines.push('## Recent form');
  for(const t of f.recentForm||[]){let w=0,d=0,l=0,gf=0,ga=0;const results=[];for(const r of t.results||[]){const home=r.home===t.team;if(!home&&r.away!==t.team)continue;const a=home?r.score?.home:r.score?.away,b=home?r.score?.away:r.score?.home;if(!Number.isFinite(a)||!Number.isFinite(b))continue;gf+=a;ga+=b;if(a>b)w++;else if(a===b)d++;else l++;results.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away)}lines.push(t.team+': '+(results.length?w+' wins, '+d+' draws, '+l+' losses in '+results.length+' recorded games; '+gf+' goals for, '+ga+' against. '+results.join('; ')+'.':'Recent results unavailable.'))}
  if(!(f.recentForm||[]).length)lines.push('Recent results unavailable.');
  lines.push(standingsSnapshot(f.standings,f.standingsRetrievedAt));
  lines.push('## Head-to-head');if(f.headToHead?.length)for(const r of f.headToHead)lines.push(r.home+' '+r.score.home+'–'+r.score.away+' '+r.away+' ('+String(r.date).slice(0,10)+').');else lines.push('Previous meetings unavailable.');
  lines.push('## What to watch');if(f.formations?.home||f.formations?.away)lines.push('Reported formations: '+(f.formations.home||'unavailable')+' vs '+(f.formations.away||'unavailable')+'.');else lines.push('Confirmed formations and tactical information are not available.');lines.push('This report summarizes available provider records; it does not invent tactical conclusions or missing statistics.');
  return lines.join('\n\n');
}
export function createIntegrations({sportsKey,rapidKey,sportmonksKey,sportsMode='direct',serperKey,routerKey,fetcher=fetch}){
  const cache=new Map(),pending=new Map(),usage=new Map();
  const useRapid=!!rapidKey||sportsMode==='rapidapi';const activeKey=useRapid?(rapidKey||sportsKey):sportsKey;const configured={sports:!!(sportmonksKey||activeKey),sportsMode:sportmonksKey?'sportmonks':useRapid?'rapidapi':'direct',news:!!serperKey,ai:!!routerKey};
  function reserve(provider,max){const day=new Date().toISOString().slice(0,10);const k=provider+'|'+day;const n=usage.get(k)||0;if(n>=max)throw err('Daily '+provider+' request budget reached. Try again tomorrow.',429);usage.set(k,n+1)}
  async function request(provider,key,ttl,max,url,options){
    const k=provider+'|'+key,hit=cache.get(k);if(hit&&Date.now()-hit.at<ttl)return hit.value;if(pending.has(k))return pending.get(k);
    const job=(async()=>{reserve(provider,max);const r=await fetcher(url,{...options,signal:AbortSignal.timeout(provider==='OpenRouter'?55000:20000)});if(!r.ok)throw err(provider+(r.status===401||r.status===403?' rejected access ('+r.status+'). Check provider key, subscription and season access.':' service unavailable ('+r.status+').'),r.status===429?429:502);const d=await r.json();if(d.errors&&(Array.isArray(d.errors)?d.errors.length:Object.keys(d.errors).length))throw err(provider+' returned a coverage, account or quota restriction.',502);if(provider==='OpenRouter'&&!answerText(d))throw err('AI model returned no visible text.',502);if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(k,{at:Date.now(),value:d});return d})();
    pending.set(k,job);try{return await job}finally{pending.delete(k)}
  }
  const sports=(path,ttl)=>{if(!activeKey)throw err('Configure API_FOOTBALL_KEY (direct) or RAPIDAPI_FOOTBALL_KEY (RapidAPI) on Render.');const base=useRapid?'https://api-football-v1.p.rapidapi.com/v3/':'https://v3.football.api-sports.io/';const headers=useRapid?{'x-rapidapi-key':activeKey,'x-rapidapi-host':'api-football-v1.p.rapidapi.com'}:{'x-apisports-key':activeKey};return request('API-Football',path,ttl,80,base+path,{headers})};
  const sm=(path,ttl)=>request('Sportmonks',path,ttl,200,'https://api.sportmonks.com/v3/football/'+path,{headers:{Authorization:sportmonksKey,Accept:'application/json'}});
  async function smDetails(m){const date=new Date(m.utcDate).toISOString().slice(0,10);const options='include=participants&per_page=50';let found=null;const candidates=[];for(let page=1;page<=5;page++){const d=await sm('fixtures/date/'+date+'?'+options+'&page='+page,3600000);for(const item of d.data||[])candidates.push(sportmonksCandidate(item));if(!d.pagination?.has_more)break}found=findFixture(m,candidates);if(!found)throw err('No matching Sportmonks fixture. Check your league and season subscription.',404);const d=await sm('fixtures/'+found.fixture.id+'?include=participants;statistics.type;lineups.player;lineups.position;formations;events.type;periods;venue',m.live?60000:1800000);if(!d.data)throw err('Sportmonks match information unavailable.',404);return mapSportmonks(d.data)}
  async function details(m){
    if(sportmonksKey)return smDetails(m);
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
  async function preview(m,lang,context={}){
    const facts={competition:m.competition?.name,home:m.home?.name,away:m.away?.name,kickoff:m.utcDate,status:m.status,score:m.score,halfTime:m.halfTime,venue:m.venue,matchday:m.matchday,minute:m.minute,goals:(m.goals||[]).slice(0,20).map(g=>({minute:g.minute,player:g.scorer?.name,team:g.team?.name})),...context};
    const coverage={recentForm:(context.recentForm||[]).some(x=>x.results?.length),headToHead:!!context.headToHead?.length,standings:!!context.standings?.length,statistics:!!context.statistics,events:!!context.events?.length||!!m.goals?.length,venue:!!(context.venue||m.venue)};
    const result=(text,source,extra={})=>({text,source,coverage,generatedAt:new Date().toISOString(),...extra});
    const fallback=()=>result(factualReport(facts),'Data-based report (AI unavailable)',{fallback:true,note:'The AI provider returned no usable analysis. This report uses available match records instead.'});
    if(!routerKey)return fallback();
    const base='report-v5|'+m.id+'|'+lang+'|'+m.status+'|'+JSON.stringify(m.score);
    const prompt='Write a professional football report in '+(lang==='am'?'Amharic':'English')+' using supplied facts only. Aim for 350–500 words if evidence permits. Use headings: Match overview, Recent form, Head-to-head, Recorded match events (venue, goals, scorers and minute when actually supplied), Tactical observations, Key takeaways. Distinguish evidence from interpretation. Do not discuss league table positions, points, points gaps, remaining fixtures or hypothetical changes to standings. A separate deterministic standings section is provided by the app; no pre-kickoff table is supplied. Never infer one. Never invent missing statistics, lineups, injuries, results or quotes; mention missing evidence briefly. Do not provide betting advice. Output only the finished report.';
    const {standings,standingsRetrievedAt,...modelFacts}=facts;
    const officialTable=standingsSnapshot(standings,standingsRetrievedAt);
    const safeReport=d=>{const resultText=answerText(d);if(lang!=='am'&&/(?:\d+\s*(?:points?|pts|fixtures remaining|games remaining)|(?:points?|pts)\s+(?:lead|gap)|(?:top|second|third)\s+(?:of the table|place)|pre[- ]kickoff\s+standings)/i.test(resultText))return fallback();return result(resultText+'\n\n'+officialTable,'AI-generated match report')};
    const call=(suffix,p,tokens)=>request('OpenRouter',base+suffix,900000,25,'https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+routerKey,'Content-Type':'application/json','X-Title':'Habesha Score'},body:JSON.stringify({model:'openrouter/free',max_tokens:tokens,temperature:0.3,reasoning:{effort:'none'},messages:[{role:'system',content:p},{role:'user',content:JSON.stringify(modelFacts)}]})});
    try{const d=await call('|full',prompt,3000);return safeReport(d)}catch(first){
      if(first.message==='AI model returned no visible text.'){try{const d=await call('|retry','Write a clear football match report with headings, based only on the supplied data. Return final prose, not reasoning. Do not discuss table positions, points, points gaps or remaining league fixtures; these are calculated separately. '+(lang==='am'?'Write in Amharic.':'Write in English.'),2200);return safeReport(d)}catch{}}
      return fallback();
    }
  }
  return {configured,details,news,preview};
}
