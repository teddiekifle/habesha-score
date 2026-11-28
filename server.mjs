import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./public/', import.meta.url);
const cache = new Map();
const pending = new Map();
const live = new Set(['IN_PLAY','PAUSED','LIVE']);
export function validDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
}
export function normalize(m) {
  return {id:m.id,competition:m.competition,area:m.area,utcDate:m.utcDate,status:m.status,minute:m.minute??null,home:m.homeTeam,away:m.awayTeam,score:m.score?.fullTime??{},halfTime:m.score?.halfTime??{},goals:m.goals??[],lineups:{home:m.homeTeam?.lineup??[],away:m.awayTeam?.lineup??[]},venue:m.venue??null,matchday:m.matchday??null,live:live.has(m.status)};
}
export function createServer({token=process.env.FOOTBALL_DATA_TOKEN,fetcher=fetch}={}) {
  async function provider(path,ttl) {
    if(!token) throw Object.assign(new Error('Live data is not configured. Add FOOTBALL_DATA_TOKEN on the server.'),{status:503});
    const key=token+'|'+path, hit=cache.get(key);
    if(hit && Date.now()-hit.time<ttl) return hit.value;
    if(pending.has(key)) return pending.get(key);
    const work=(async()=>{
      const resp=await fetcher('https://api.football-data.org/v4'+path,{headers:{'X-Auth-Token':token},signal:AbortSignal.timeout(12000)});
      if(!resp.ok) throw Object.assign(new Error(resp.status===429?'Sports provider rate limit reached. Try again shortly.':resp.status===403?'This competition or feature is not included in the provider plan.':'Sports provider is temporarily unavailable.'),{status:resp.status===429?429:502});
      const value=await resp.json();
      if(cache.size>=200) cache.delete(cache.keys().next().value);
      cache.set(key,{time:Date.now(),value}); return value;
    })();
    pending.set(key,work); try{return await work}finally{pending.delete(key)}
  }
  return http.createServer(async(req,res)=>{
    const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
    try{
      const u=new URL(req.url,'http://localhost');
      if(req.method!=='GET') return json(405,{error:'Method not allowed'});
      if(u.pathname==='/api/status') return json(200,{configured:!!token,provider:'football-data.org'});
      if(u.pathname==='/api/matches'){
        const date=u.searchParams.get('date');
        if(!validDate(date)) return json(400,{error:'Invalid date'});
        // Addis Ababa day overlaps the preceding UTC day.
        const prev=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
        const next=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
        const data=await provider('/matches?dateFrom='+prev+'&dateTo='+next,60000);
        const local=(x)=>new Date(Date.parse(x)+10800000).toISOString().slice(0,10);
        return json(200,{matches:(data.matches??[]).filter(m=>local(m.utcDate)===date).map(normalize),updatedAt:new Date().toISOString()});
      }
      const detail=u.pathname.match(/^\/api\/matches\/(\d+)$/);
      if(detail) return json(200,normalize(await provider('/matches/'+detail[1],60000)));
      const standings=u.pathname.match(/^\/api\/standings\/(\d+|[A-Z0-9]{2,5})$/);
      if(standings) return json(200,await provider('/competitions/'+standings[1]+'/standings',300000));
      const files={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.js':'app.js','/icon.svg':'icon.svg'};
      const file=files[u.pathname]; if(!file)return json(404,{error:'Not found'});
      const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml'};
      res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' https: data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"});
      res.end(await readFile(new URL(file,root)));
    }catch(e){json(e.status||502,{error:e.status?e.message:'Unable to load sports data. Please retry.'})}
  });
}
if(process.argv[1]===fileURLToPath(import.meta.url)) createServer().listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Habesha Score running'));
