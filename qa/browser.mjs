// Deterministic browser QA against the actual app shell with synthetic provider API responses.
// Run with Playwright installed: NODE_PATH=... CHROMIUM_PATH=/usr/bin/chromium node qa/browser.mjs
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createServer} from '../server.mjs';
const require=createRequire(import.meta.url);
const playwright=require('playwright');
const engine=process.env.QA_BROWSER||'chromium';
const server=createServer({token:'',sportsKey:'',sportmonksKey:'',rapidKey:'',routerKey:'',serperKey:''});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await playwright[engine].launch({headless:true,...(process.env.CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH}:{}),...(engine==='chromium'?{args:['--no-sandbox']}: {})});
const now=Date.now(), dt=hours=>new Date(now+hours*3600000).toISOString();
const league={id:2021,name:'Example Premier League',code:'PL',area:{name:'England'}};
const home={id:57,name:'Arsenal FC',shortName:'Arsenal'},away={id:65,name:'Manchester City FC',shortName:'Man City'};
const match=(id,h,status,category)=>({id,home,away,competition:league,area:league.area,utcDate:dt(h),status,category,live:category==='live',minute:category==='live'?28:null,lastUpdated:dt(0),score:category==='upcoming'?{}:{home:2,away:1},halfTime:{home:1,away:0},venue:'Example Stadium',goals:[],lineups:{home:[],away:[]},formations:{},statistics:{home:{},away:{}}});
const done=match(101,-5,'FINISHED','finished'),live=match(102,-0.5,'IN_PLAY','live'),next=match(103,4,'TIMED','upcoming'),pending=match(104,-3,'TIMED','pending'),matches=[next,live,pending,done];
const player={id:9,name:'Example Player',position:'Forward',nationality:'Ethiopian'};
const eleven=prefix=>Array.from({length:11},(_,i)=>({name:prefix+' '+(i+1),shirtNumber:i+1,position:i===0?'goalkeeper':'forward',providerPlayerId:i+(prefix==='Home Player'?101:201),captain:i===0}));
const rich={lineupSource:'DataSportsAPI',lineups:{home:eleven('Home Player'),away:eleven('Away Player')},formations:{home:'4-3-3',away:'4-4-2'},statistics:{home:{Possession:60,Shots:12},away:{Possession:40,Shots:5}},events:[{minute:20,type:'Goal',player:'Example Player',team:'Arsenal'}]};
const standings={standings:[{type:'TOTAL',table:[{position:1,team:home,playedGames:12,won:9,draw:2,lost:1,goalDifference:10,points:29,form:'W,W,D'}]}]};
const articles={articles:[{title:'Example football headline',link:'https://example.com/football',source:'Example source',snippet:'Synthetic test article'}]};
const checks=[], failures=[];
async function check(name,fn){try{await fn();checks.push(name);console.log('PASS',name)}catch(e){failures.push({name,error:e.message.split('\n')[0]});console.log('FAIL',name,e.message.split('\n')[0])}}
let failFeed=false;
async function setup(viewport){
 const context=await browser.newContext({viewport,serviceWorkers:'block'});
 await context.addInitScript(()=>{window.qaVitals={lcp:null,cls:0,interactions:[]};try{new PerformanceObserver(l=>{for(const x of l.getEntries())window.qaVitals.lcp=x.startTime}).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(l=>{for(const x of l.getEntries())if(!x.hadRecentInput)window.qaVitals.cls+=x.value}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const x of l.getEntries())if(x.interactionId)window.qaVitals.interactions.push(x.duration)}).observe({type:'event',buffered:true,durationThreshold:16})}catch{}});
 const page=await context.newPage();
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/api/**',async route=>{const u=new URL(route.request().url()),p=u.pathname;let body;
  if(p==='/api/live-chances'){const now=Date.now();body={available:true,rows:[{...live,signals:[{side:'home',type:'bigChance',observedAt:now,expiresAt:now+20000}]}]}}
  else if(p==='/api/matches'){if(failFeed){await route.fulfill({status:502,json:{error:'Example provider temporarily unavailable'}});return}body={matches,updatedAt:dt(0)}}
  else if(p==='/api/competitions')body={competitions:[league,{id:'sm-98',name:'Example Ethiopian League',area:{name:'Ethiopia'}}]};
  else if(p.endsWith('/rich'))body=rich;
  else if(p.endsWith('/ratings')){const ratings=[{name:'Home Player 1',team:'Arsenal FC',side:'home',rating:8.1},{name:'Away Player 1',team:'Manchester City FC',side:'away',rating:7.2}];body={source:'Synthetic provider',phase:'fulltime',ratings,firstHalf:{ratings:[{...ratings[0],rating:7.1}],capturedAt:dt(-4)},fullTime:{ratings,capturedAt:dt(-3)}}}
  else if(p.endsWith('/preview'))body={text:'## Match overview\nSynthetic report based on test facts.',source:'Test analysis'};
  else if(p.endsWith('/news')||p==='/api/news')body=articles;
  else if(p.endsWith('/head2head')||p.endsWith('/form'))body={matches:[{...done,utcDate:dt(-100)}]};
  else if(p.startsWith('/api/standings/'))body=standings;
  else if(p.startsWith('/api/matches/'))body=matches.find(m=>m.id===Number(p.split('/').at(-1)));
  else if(p.endsWith('/matches'))body={matches:[next,done]};
  else if(p.endsWith('/scorers'))body={scorers:[{player,team:home,goals:8,assists:3}]};
  else if(p.endsWith('/teams'))body={teams:[home,away]};
  else if(p.startsWith('/api/teams/'))body={...home,area:league.area,founded:1886,venue:'Example Stadium',coach:{name:'Example Coach'},runningCompetitions:[league],squad:[player]};
  else if(p==='/api/players/ds-101')body={id:'ds-101',name:'Home Player 1',position:'goalkeeper',currentTeam:home};
  else if(p==='/api/players/ds-101/statistics'){
   const stat=(team,competition,n)=>({season:'26/27',team,competition,statistics:{appearances:12,cleanSheets:n,saves:21}});
   body={club:[stat(home,'Club Competition',5)],national:[stat({name:'Example Country'},'Country Competition',3)],nationalTeams:[],source:'DataSportsAPI'};
  }
  else if(p.startsWith('/api/players/'))body={...player,currentTeam:home};
  else body={configured:true};
  await route.fulfill({status:body?200:404,json:body||{error:'Not available'}})
 });
 return {context,page,errors};
}
const visible=(p,s)=>p.locator(s).first().waitFor({state:'visible'});
const nav=(p,n)=>p.locator('[data-nav="'+n+'"]:visible').first().click();
const resultText=(p,t)=>p.locator('#results').getByText(t,{exact:true}).first().waitFor({state:'visible'});
const sub=(p,t)=>p.locator('#results .subtabs').getByRole('button',{name:t,exact:true}).first().click();
try{
 const {context,page:p,errors}=await setup({width:1440,height:900});
 await p.goto(origin);await visible(p,'.kickoff-group');
 await check('Smoke: homepage, directory and all four fixtures',async()=>{assert.equal(await p.locator('.kickoff-group .matchrow').count(),4);assert.match(await p.title(),/Habesha Score/)});
 await check('Provider-reported big chance highlights attacking team only',async()=>{const target=p.locator('.matchrow [data-chance-match="102"][data-chance-side="home"].chance-big');await target.waitFor({state:'visible'});assert.match(await target.innerText(),/Big chance/);assert.equal(await p.locator('.matchrow [data-chance-match="102"][data-chance-side="away"].chance-big').count(),0)});
 await check('Clock rendering: finished, scheduled and pending rows never crash the mixed fixture list',async()=>{assert.equal(await p.locator('.matchrow').count(),4);assert.equal(await p.locator('#results').getByText('Sports feed unavailable',{exact:true}).count(),0);assert.equal(await p.locator('.matchrow [data-match-clock]').count(),1);for(const value of ['finished','upcoming','pending','live','all']){await p.locator('[data-filter="'+value+'"]').click();assert.equal(await p.locator('.matchrow').count(),value==='all'?4:1);assert.equal(await p.locator('#results').getByText('Sports feed unavailable',{exact:true}).count(),0)}});
 await check('Search and clear',async()=>{await p.locator('#search').fill('nonexistent');await resultText(p,'No confirmed matches in this filter');await p.locator('#clear-search').click();assert.equal(await p.locator('.kickoff-group .matchrow').count(),4)});
 await check('Live, finished, upcoming, awaiting filters',async()=>{for(const value of ['live','finished','upcoming','pending']){await p.locator('[data-filter="'+value+'"]').click();assert.equal(await p.locator('.matchrow').count(),1)}await p.locator('[data-filter="all"]').click()});
 await check('Date selection and refresh',async()=>{const old=await p.locator('#date').inputValue();await p.locator('#next').click();await visible(p,'.kickoff-group');assert.notEqual(await p.locator('#date').inputValue(),old);await p.locator('#prev').click();await visible(p,'.kickoff-group');assert.equal(await p.locator('#date').inputValue(),old);await p.locator('#refresh').click();await visible(p,'.kickoff-group')});
 await check('Follow match persists after reload and can be removed',async()=>{await p.locator('.matchrow .star').first().click();await nav(p,'favorites');await visible(p,'.matchrow');await p.reload();await visible(p,'.matchrow');assert.equal(await p.locator('.matchrow .star').first().getAttribute('aria-pressed'),'true');await p.locator('.matchrow .star').first().click();await resultText(p,'No followed matches in this filter.')});
 await check('Match centre, live score details and report',async()=>{await nav(p,'matches');await visible(p,'.matchrow');await p.locator('.matchrow .matchteams').first().click();await resultText(p,'Match information');await p.getByRole('button',{name:'Generate detailed AI analysis'}).click();await resultText(p,'Synthetic report based on test facts.')});
 for(const [tab,expected] of [['Events','Match events'],['Lineups','Starting lineups'],['Stats','Match statistics'],['H2H','Previous meetings'],['Table','Standings'],['News','Football headlines']])await check('Match tab '+tab,async()=>{await sub(p,tab);await resultText(p,expected);if(tab==='Lineups')assert.equal(await p.locator('.pitch-player').count(),22);if(tab==='Stats')await resultText(p,'Possession');if(tab==='Events')await p.locator('.event').first().waitFor()});
 await check('Lineup player opens profile, shows club and country clean sheets, and returns to the lineup',async()=>{
  await sub(p,'Lineups');
  assert.equal(await p.locator('.pitch-player .captain-badge').count(),2);
  await p.locator('a.pitch-player[href="#player/ds-101"]').click();
  await resultText(p,'Player information');
  await resultText(p,'Club statistics');
  await resultText(p,'National-team statistics');
  assert.match(await p.locator('table').first().innerText(),/Club Competition[\s\S]*5/);
  assert.match(await p.locator('table').last().innerText(),/Country Competition[\s\S]*3/);
  await p.getByRole('button',{name:'‹ Back to lineups'}).click();
  await resultText(p,'Starting lineups');
  assert.match(p.url(),/#match\/\d+\/lineups$/);
 });
 await check('Player ratings show different first-half and full-time snapshots',async()=>{await sub(p,'Ratings');await resultText(p,'Player ratings');await resultText(p,'8.1');await p.locator('#results .panel .subtabs').getByText('First half',{exact:true}).click();await resultText(p,'7.1')});
 await check('Club profile, squad and fixtures',async()=>{await p.locator('.scorehead .club').first().click();await resultText(p,'Example Coach');await sub(p,'Squad');await resultText(p,'Example Player');await sub(p,'Matches');await visible(p,'.kickoff-group');assert.equal(await p.locator('.matchrow').count(),2)});
 await check('Player profile',async()=>{await sub(p,'Squad');await p.getByRole('button',{name:'Example Player'}).click();await resultText(p,'Player information')});
 await check('Competitions browse, search and league tabs',async()=>{await nav(p,'competitions');await visible(p,'.directory-item');await p.locator('#league-search').fill('Ethiopia');assert.equal(await p.locator('.directory-item').count(),1);await p.locator('#clear-league-search').click();await p.locator('.directory-item').filter({hasText:league.name}).click();await resultText(p,'Standings');for(const [tab,sel] of [['Fixtures','.kickoff-group'],['Top scorers','table'],['Clubs','.clubgrid']]){await sub(p,tab);await visible(p,sel)}});
 await check('News navigation',async()=>{await nav(p,'news');await resultText(p,'Example football headline')});
 await check('Feed failure and recovery',async()=>{failFeed=true;await nav(p,'matches');await resultText(p,'Sports feed unavailable');failFeed=false;await p.getByRole('button',{name:'Try again'}).click();await visible(p,'.kickoff-group')});
 await check('Theme and locale persistence',async()=>{await p.locator('#theme').click();const dark=await p.locator('body').evaluate(x=>x.classList.contains('dark'));await p.locator('#locale').click();assert.equal(await p.locator('html').getAttribute('lang'),'am');assert.equal(await p.locator('[data-filter=finished]').textContent(),'የተጠናቀቁ');assert.equal(await p.locator('#search').getAttribute('placeholder'),'ቡድኖችን ወይም ሊጎችን ፈልግ');assert.equal(await p.locator('footer a[href*="github.com"]').count(),0);await p.reload();await visible(p,'.kickoff-group');assert.equal(await p.locator('html').getAttribute('lang'),'am');assert.equal(await p.locator('body').evaluate(x=>x.classList.contains('dark')),dark);await p.locator('#locale').click()});
 await check('No uncaught browser errors',async()=>assert.deepEqual(errors,[]));
 console.log('LAB_VITALS (diagnostic, not field CWV)',JSON.stringify(await p.evaluate(()=>window.qaVitals)));
 await context.close();
 for(const [w,h] of [[320,640],[390,844],[640,900],[768,1024],[844,390],[1024,768],[1440,900]]){
   const {context:c,page:q}=await setup({width:w,height:h});await q.goto(origin);await visible(q,'.kickoff-group');
   await check('Responsive '+w+'x'+h,async()=>{const m=await q.evaluate(()=>({view:innerWidth,width:document.documentElement.scrollWidth,nav:[...document.querySelectorAll('nav')].filter(n=>n.getBoundingClientRect().height>0).length}));assert.ok(m.width<=m.view+1,JSON.stringify(m));assert.ok(m.nav>0,'No visible navigation')});
   await check('Responsive match/profile '+w+'x'+h,async()=>{await q.locator('.matchrow .matchteams').first().click();await resultText(q,'Match information');assert.ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Match profile horizontal overflow')});
   await c.close();
 }
 const {context:c,page:q}=await setup({width:390,height:844});await q.goto(origin);await visible(q,'.kickoff-group');
 await check('Keyboard: first Tab focus and visible search focus',async()=>{await q.keyboard.press('Tab');assert.equal(await q.evaluate(()=>document.activeElement.className),'skip-link');await q.keyboard.press('Enter');assert.equal(await q.evaluate(()=>document.activeElement.id),'main-content');await q.locator('#search').focus();assert.ok(await q.locator('#search').evaluate(x=>getComputedStyle(x).outlineStyle!=='none'||getComputedStyle(x.parentElement).outlineStyle!=='none'||getComputedStyle(x.parentElement).boxShadow!=='none'),'Search focus is invisible')});
 await check('Active navigation and selected date/filter announce their state',async()=>{assert.equal(await q.locator('[data-nav=matches]:visible').getAttribute('aria-current'),'page');assert.equal(await q.locator('[data-filter=all]').getAttribute('aria-pressed'),'true');assert.equal(await q.locator('.day.active').getAttribute('aria-pressed'),'true')});
 await check('Accessible name on visible controls',async()=>{const list=await q.evaluate(()=>[...document.querySelectorAll('button,input,a')].filter(x=>x.getBoundingClientRect().width&&x.getBoundingClientRect().height).filter(x=>!(x.getAttribute('aria-label')||x.textContent.trim()||x.title||x.querySelector('img[alt]:not([alt=""])'))).map(x=>x.outerHTML.slice(0,150)));assert.deepEqual(list,[])});
 await c.close();
}finally{await browser.close();await new Promise(r=>server.close(r))}
console.log(JSON.stringify({passed:checks.length,failed:failures.length,failures},null,2));if(failures.length)process.exitCode=1;
