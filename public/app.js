import {clubColorParts} from './club-colors.js';
import {EAT,formatWallClock} from './wall-clock.js';
import {validPlayerQuery,ratingPlayerReference,lineupPlayerReference} from './player-directory.js';
import {rankRatings,ratingFor,validRating} from './player-ratings.js';
import {renderTable} from './table.js';
import {matchChanceSignal,CHANCE_POLL} from './chance-signal.js';
import {translate,localizedError} from './i18n.js';
import {sortFixtures,kickoffGroups,leagueFixtures} from './fixture-order.js';
import {liveMatchClock,syncClockSnapshot} from './match-clock.js';
const $=id=>document.getElementById(id), root=$('results');
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=translateText(text);if(cls)n.className=cls;return n};
function button(text,fn,cls){const n=e('button',text,cls);n.type='button';n.onclick=fn;return n}
function read(key,def){try{return JSON.parse(localStorage.getItem('hs-'+key))??def}catch{return def}}
function save(key,v){try{localStorage.setItem('hs-'+key,JSON.stringify(v))}catch{}}
let lang=read('lang','en')==='am'?'am':'en', followed=read('following',{matches:{},teams:{},competitions:{},players:{}});for(const k of ['matches','teams','competitions','players'])followed[k]??={};
const translateText=value=>translate(lang,value), uiError=value=>localizedError(lang,value);
const locale=()=>lang==='am'?'am-ET-u-ca-gregory':'en-GB';
try{const legacy=JSON.parse(localStorage.getItem('habesha-favorites')||'{}');if(!localStorage.getItem('hs-following')){Object.assign(followed.matches,legacy);save('following',followed)}}catch{}
const dateOf=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:EAT,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const clock=d=>formatWallClock(d,lang);
function shift(d,n){const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)}
const fullDate=d=>new Intl.DateTimeFormat(locale(),{timeZone:EAT,weekday:'short',day:'numeric',month:'short'}).format(new Date(d));
const upcoming=m=>m.category?m.category==='upcoming':['TIMED','SCHEDULED'].includes(m.status)&&Date.parse(m.utcDate)>Date.now();
const pendingMatch=m=>m.category==='pending'||(!m.category&&['TIMED','SCHEDULED'].includes(m.status)&&Date.parse(m.utcDate)<=Date.now());
const isLive=m=>m.category?m.category==='live':m.live;
const finished=m=>['FINISHED','AWARDED'].includes(m.status);
function status(m){if(pendingMatch(m))return 'Awaiting update';return liveMatchClock(m)?.label??(finished(m)?'FT':upcoming(m)?clock(m.utcDate):String(m.status||'').replaceAll('_',' '))}
function displayClock(m,now=Date.now()){return liveMatchClock(m,now,clockSnapshots.get(String(m.id)))}
function clockTitle(v){return v?.source==='Sportmonks'?'Provider-reported match time':v?.source==='DataSportsAPI'?'Match clock from DataSportsAPI':v?.unavailable?'Exact match minute unavailable from the provider':'Provider-reported match status or minute'}
function clockNode(tag,m,cls){const n=e(tag,status(m),cls);const id=String(m.id);if(isLive(m)){n.dataset.matchClock=id;const snap=syncClockSnapshot(m,clockSnapshots.get(id));if(snap)clockSnapshots.set(id,snap);else clockSnapshots.delete(id);const v=displayClock(m);if(v)n.textContent=translateText(v.label);n.title=translateText(clockTitle(v));n.classList.toggle('estimated-clock',!!v?.estimated);clockMatches.set(id,m)}else{clockSnapshots.delete(id);clockMatches.delete(id)}return n}
const name=t=>t?.shortName||t?.name||'TBD';
const compId=c=>c?.id??c?.code;
const clockSnapshots=new Map(),clockMatches=new Map(),matchStore=new Map(), compStore=new Map(), teamStore=new Map();
const popular=[{code:'PL',name:'Premier League',area:{name:'England'}},{code:'CL',name:'Champions League',area:{name:'Europe'}},{code:'PD',name:'La Liga',area:{name:'Spain'}},{code:'BL1',name:'Bundesliga',area:{name:'Germany'}},{code:'SA',name:'Serie A',area:{name:'Italy'}},{code:'FL1',name:'Ligue 1',area:{name:'France'}}];
let matches=[],directory=[],coverageWarning=null,directoryWarning=null,day=dateOf(),filter='all',epoch=0,route=['matches'],activeTab='',loading=false, lastUpdate=null,loadedDay=null;
const apiCache=new Map();
let warmingPromise=null;
async function api(path,ttl=0){const cached=apiCache.get(path);if(cached&&Date.now()-cached.at<ttl)return cached.value;
  const read=async()=>{const r=await fetch(path);const ct=r.headers.get('content-type')||'';if(!ct.includes('json')||r.status===503&&!r.ok&&ct.includes('html'))throw Object.assign(new Error('Server waking up'),{warming:true});const v=await r.json();if(!r.ok)throw new Error(v.error||'Data unavailable');return v};
  let v;try{v=await read()}catch(err){if(!err.warming)throw err;setConnection('Server waking up…');if(!warmingPromise){warmingPromise=(async()=>{for(const interval of [2000,3000,5000,8000,10000,12000,15000,15000]){await new Promise(r=>setTimeout(r,interval));try{const r=await fetch('/api/status',{cache:'no-store'});if(r.ok&&(r.headers.get('content-type')||'').includes('json')){const d=await r.json();if(typeof d.configured==='boolean')return}}catch{}}throw new Error('The free server is still starting. Please retry in a moment.')})().finally(()=>{warmingPromise=null})}await warmingPromise;v=await read()}
  if(!v.coverageWarning)apiCache.set(path,{at:Date.now(),value:v});return v}
function crest(url,label){const fallback=e('span',(label||'?').slice(0,2).toUpperCase(),'crest placeholder');if(!url||!/^https:\/\//.test(url))return fallback;const x=e('img',null,'crest');x.src=url;x.alt='';x.loading='lazy';x.onerror=()=>x.replaceWith(fallback);return x}
function go(...parts){const hash='#'+parts.map(encodeURIComponent).join('/');if(location.hash===hash)navigate();else location.hash=hash}
function star(kind,obj,id){const on=!!followed[kind][id];const b=button(on?'★':'☆',()=>{if(followed[kind][id])delete followed[kind][id];else followed[kind][id]=obj;save('following',followed);b.textContent=followed[kind][id]?'★':'☆';b.classList.toggle('on',!!followed[kind][id]);b.setAttribute('aria-pressed',String(!!followed[kind][id]));updateContext();if(route[0]==='favorites')renderFavorites()},'star'+(on?' on':''));b.setAttribute('aria-label',translateText('Follow '+(obj.name||(obj.home&&obj.away?name(obj.home)+(lang==='am'?' ከ ':' vs ')+name(obj.away):kind))));b.setAttribute('aria-pressed',String(on));return b}
function empty(title,body,retry){const x=e('div',null,'empty');if(retry)x.setAttribute('role','alert');x.append(e('h3',title),e('p',body));if(retry)x.append(button('Try again',retry,'action'));return x}
function panel(title){const p=e('section',null,'panel');if(title)p.append(e('h3',title));return p}
function setRoot(...nodes){root.replaceChildren(...nodes);const visible=new Set([...document.querySelectorAll('[data-match-clock]')].map(n=>n.dataset.matchClock));for(const key of clockMatches.keys())if(!visible.has(key))clockMatches.delete(key);queueMicrotask(()=>{paintChances();pollLiveChances()})}
let connectionLabel='Connecting…';
function setConnection(label,error=false){connectionLabel=label;$('connection').textContent=translateText(label);$('connection').classList.toggle('error',error)}
function remember(list){for(const m of list){if(finished(m)){const old=matchStore.get(m.id);if(!old||!finished(old)){for(const id of [m.competition?.id,m.competition?.code].filter(Boolean))apiCache.delete('/api/standings/'+id)}}if(!isLive(m)){clockSnapshots.delete(String(m.id))}matchStore.set(m.id,m);for(const t of [m.home,m.away])if(t?.id)teamStore.set(t.id,t);if(m.competition)compStore.set(String(compId(m.competition)),{...m.competition,area:m.area});if(followed.matches[m.id])followed.matches[m.id]=m}save('following',followed)}
let chanceRows=[],chanceRequest=false,chanceLastFetch=0;
function chanceTeam(node,m,side){
 node.classList.add('chance-team');node.dataset.chanceMatch=String(m.id);node.dataset.chanceSide=side;
 const badge=e('span',null,'chance-badge');badge.hidden=true;badge.setAttribute('role','status');node.append(badge);
 return node
}
function chanceMatch(id){return matchStore.get(/^\d+$/.test(id)?Number(id):id)}
function paintChances(){
 for(const node of document.querySelectorAll('[data-chance-match]')){
  const m=chanceMatch(node.dataset.chanceMatch),signal=m&&matchChanceSignal(m,chanceRows,node.dataset.chanceSide);
  const b=node.querySelector('.chance-badge'),label=signal?translateText(signal.type==='bigChance'?'Big chance':'Dangerous attack'):'';
  node.classList.toggle('chance-big',signal?.type==='bigChance');node.classList.toggle('chance-danger',signal?.type==='dangerousAttack');
  if(b){if(b.textContent!==label)b.textContent=label;b.hidden=!signal}
 }
}
async function pollLiveChances(){
 if(document.hidden||chanceRequest||Date.now()-chanceLastFetch<CHANCE_POLL)return;
 const targets=[...document.querySelectorAll('[data-chance-match]')];
 if(!targets.some(n=>{const m=chanceMatch(n.dataset.chanceMatch);return m&&isLive(m)&&['IN_PLAY','LIVE','EXTRA_TIME'].includes(m.status)}))return;
 chanceRequest=true;chanceLastFetch=Date.now();
 try{const data=await api('/api/live-chances');chanceRows=data.available&&Array.isArray(data.rows)?data.rows:[]}catch{chanceRows=[]}finally{chanceRequest=false;paintChances()}
}
function teamLine(t,s){const n=e('div',null,'teamline');n.append(crest(t?.crest,name(t)),e('span',name(t),'name'),e('span',s??'–','score'));return n}
function matchRow(m){const row=e('div',null,'matchrow');const st=e('div',null,'matchstatus'+(isLive(m)?' live':''));st.append(clockNode('b',m));if(isLive(m)||finished(m))st.append(e('small',clock(m.utcDate)));const teams=button(null,()=>go('match',m.id),'matchteams');teams.setAttribute('aria-label',translateText('Match details: '+name(m.home)+(lang==='am'?' ከ ':' vs ')+name(m.away)));teams.append(chanceTeam(teamLine(m.home,m.score?.home),m,'home'),chanceTeam(teamLine(m.away,m.score?.away),m,'away'));row.append(st,teams,star('matches',m,m.id));return row}
function groupMatches(list){const groups=new Map();for(const m of sortFixtures(list)){const key=compId(m.competition)||'other';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m)}const nodes=[];for(const group of groups.values()){const m=group[0],c=m.competition||{},box=e('section',null,'matchgroup'),head=e('div',null,'grouphead'),label=button(null,()=>go('competition',compId(c)),'league-label'),info=e('div');info.append(e('b',c.name||'Football'),e('small',m.area?.name||'International'));label.append(crest(c.emblem,c.name),info);head.append(label,e('span',group.length+(group.length===1?' match':' matches'),'count'));box.append(head,...group.map(matchRow));nodes.push(box)}return nodes}
function filtered(list){const q=$('search').value.trim().toLowerCase();return list.filter(m=>(filter==='all'||filter==='live'&&isLive(m)||filter==='finished'&&finished(m)||filter==='upcoming'&&upcoming(m)||filter==='pending'&&pendingMatch(m))&&(!q||[m.home?.name,m.away?.name,m.home?.shortName,m.away?.shortName,m.competition?.name,m.area?.name].some(s=>s&&(s.toLowerCase().includes(q)||String(translateText(s)).toLowerCase().includes(q)))))}
function spotlight(list){const items=[...list.filter(isLive),...list.filter(m=>!isLive(m)&&upcoming(m)),...list.filter(m=>finished(m))].slice(0,4);if(!items.length)return null;const box=e('section',null,'spotlight'),heading=e('div',null,'spotlight-title');heading.append(e('b','Matchday spotlight'),e('span',items.some(isLive)?'● LIVE NOW':'MATCHDAY'));box.append(heading);const rail=e('div',null,'spotlight-rail');for(const m of items){const card=button(null,()=>go('match',m.id),'spotlight-card'),top=e('div',null,'spotlight-top'),score=e('div',null,'spotlight-score');top.append(e('span',m.competition?.name||'Football'),clockNode('span',m,isLive(m)?'featured-live':'featured-time'));const side=t=>{const div=e('div',null,'spotlight-team');div.append(crest(t?.crest,name(t)),e('span',name(t)));return div};score.append(chanceTeam(side(m.home),m,'home'),e('strong',(m.score?.home??'–')+' : '+(m.score?.away??'–')),chanceTeam(side(m.away),m,'away'));card.append(top,score,e('span',upcoming(m)?'Match preview  ›':'Match centre  ›','spotlight-link'));rail.append(card)}box.append(rail);return box}
function chronologicalMatches(list,showDate=false){return kickoffGroups(list).map(({kickoff,fixtures})=>{const box=e('section',null,'kickoff-group');box.append(e('h3',kickoff==='unknown'?'Kickoff to be confirmed':(showDate?fullDate(kickoff)+' · ':'')+clock(kickoff)+' EAT','kickoff-heading'),...groupMatches(fixtures));return box})}
function fixtureCoverageNotice(){
 const notice=e('div',null,'provider-note fixture-coverage');
 notice.append(e('p',coverageWarning),button('Retry fixtures',()=>loadMatches(true),'action'));
 return notice;
}
function renderMatches(){const list=sortFixtures(filtered(matches));const featured=filter==='all'&&!$('search').value?spotlight(list):null;setRoot(...(coverageWarning?[fixtureCoverageNotice()]:[]),...(featured?[featured]:[]),...(list.length?[e('p','All fixtures · earliest kickoff first · East Africa Time','fixture-order-note'),...chronologicalMatches(list)]:[empty('No confirmed matches in this filter',matches.some(pendingMatch)?'Some scores are awaiting a provider update. Check the Awaiting tab.':'Try another date or filter.')]));$('live-count').textContent=matches.filter(isLive).length||'';updateContext()}
function renderDates(){$('date').value=day;$('dates').replaceChildren(...Array.from({length:7},(_,i)=>{const d=shift(day,i-3),dt=new Date(d+'T12:00:00Z'),b=button(null,()=>chooseDate(d),'day'+(d===day?' active':''));b.setAttribute('aria-pressed',String(d===day));b.setAttribute('aria-label',fullDate(d+'T12:00:00Z')+' '+d.slice(0,4));b.append(e('span',d===dateOf()?'Today':new Intl.DateTimeFormat(locale(),{weekday:'short',timeZone:EAT}).format(dt)),e('strong',dt.getUTCDate()),e('span',new Intl.DateTimeFormat(locale(),{month:'short',timeZone:EAT}).format(dt)));return b}));document.querySelectorAll('[data-filter]').forEach(b=>{const selected=b.dataset.filter===filter;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))})}
function chooseDate(d){day=d;renderDates();loadMatches()}
async function loadMatches(silent=false){const id=++epoch;loading=true;if(!silent)setRoot(empty('Loading matches…','Connecting to the football feed. If the free server is asleep, this can take about a minute.'));try{const data=await api('/api/matches?date='+encodeURIComponent(day));if(id!==epoch)return;coverageWarning=data.coverageWarning;matches=(data.matches||[]).map(m=>{const old=matchStore.get(m.id);return old&&old.lastUpdated&&m.lastUpdated&&old.lastUpdated>m.lastUpdated?mergeMatch(m,old):m});remember(matches);lastUpdate=data.updatedAt;loadedDay=day;setConnection((data.pendingCount?data.pendingCount+' awaiting updates · ':'')+'Checked '+clock(lastUpdate)+' EAT');renderMatches()}catch(err){if(id!==epoch)return;setConnection('Feed unavailable',true);if(silent&&matches.length)return;setRoot(empty('Sports feed unavailable',uiError(err.message),()=>loadMatches()))}finally{if(id===epoch)loading=false}}
function updateContext(){const live=matches.filter(isLive).slice(0,5);$('live-preview').replaceChildren(...(live.length?live.map(m=>{const b=button(null,()=>go('match',m.id));b.append(e('span',name(m.home)+' – '+name(m.away)),e('b',(m.score?.home??'–')+':'+(m.score?.away??'–')));return b}):[e('p',loadedDay===day?'No live matches on selected day.':'Open Matches to view live scores.')]));const teams=Object.values(followed.teams);$('club-preview').replaceChildren(...(teams.length?teams.slice(0,6).map(t=>button(name(t),()=>go('team',t.id))):[e('p','Follow clubs from a match or club profile.')]))}
function leagueLink(c){const b=button(null,()=>go('competition',compId(c)),'league-link');b.append(crest(c.emblem,c.code||c.name),e('span',c.name));return b}
function countryGroups(list){const groups=new Map();for(const c of list){const area=c.area?.name||'International';if(!groups.has(area))groups.set(area,[]);groups.get(area).push(c)}return [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))}
function leagueSearchMatches(c,query){const normalize=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9\u1200-\u137f]+/g,' ').trim();const q=normalize(query);if(!q)return true;const area=normalize(c.area?.name),name=normalize(c.name);const fields=[name,area,normalize(translateText(c.name)),normalize(translateText(c.area?.name))];if(area==='spain'&&name==='la liga')fields.push('laliga primera division spanish la liga la liga ea sports');if(area==='ethiopia'&&name.includes('premier league'))fields.push('ethiopian premier league ethio league epl ethiopia');if(area==='saudi arabia'&&(name.includes('pro league')||name.includes('professional league')||name.includes('prof league')))fields.push('spl saudi pro league saudi professional league roshn');if(['united states','usa'].includes(area)&&(/\bmls\b/.test(name)||name.includes('major league soccer')))fields.push('mls major league soccer usa');return fields.some(f=>f.includes(q))}
function renderDirectory(){const list=directory.length?directory:popular;const q=$('league-search').value;const filtered=list.filter(c=>leagueSearchMatches(c,q));const p=panel('Browse '+list.length+' competitions');if(directoryWarning)p.append(e('p',directoryWarning,'provider-note'));if(!filtered.length)p.append(empty('No leagues found','Try a league name or country. Only competitions supplied by connected providers are shown.'));for(const [area,items] of countryGroups(filtered)){p.append(e('div',area,'directory-head'));for(const c of items){const b=button(null,()=>go('competition',compId(c)),'directory-item');b.append(crest(c.emblem,c.name),e('b',c.name),e('span','›'));p.append(b)}}setRoot(p)}
async function loadDirectory(force=false){try{const d=await api('/api/competitions',force?0:3600000);directory=d.competitions||[];directoryWarning=d.coverageWarning;for(const c of directory)compStore.set(String(compId(c)),c);drawDirectorySidebar();if(route[0]==='competitions')renderDirectory()}catch{$('countries').replaceChildren(e('p','Directory unavailable.'));if(route[0]==='competitions')renderDirectory()}}
let favoriteTab='Games', favoriteLive=false;
const lineupPlayerSnapshots=new Map();
let playerQuery='',playerResults=null,playerSearchBusy=false,playerSearchMessage='',playerSearchSequence=0;
function playerPhoto(person,large=false){
 const box=e('div',null,'player-photo'+(large?' player-photo-large':''));
 const fallback=e('span',(person?.name||'?').split(/\s+/).slice(0,2).map(n=>n[0]||'').join('').toUpperCase(),'player-photo-fallback');
 const url=person?.crest||person?.photo;
 if(typeof url==='string'&&/^https:\/\//i.test(url)){
  const img=e('img');img.src=url;img.alt=person?.name||translateText('Player');img.loading=large?'eager':'lazy';img.onerror=()=>img.replaceWith(fallback);box.append(img);
 }else box.append(fallback);
 return box
}
function followedPlayerRow(person){
 const row=e('div',null,'player-discovery-row'),profile=button(null,()=>go('player',person.id),'player-discovery-profile'),info=e('div');
 info.append(e('b',person.name),e('small',[person.position,person.nationality].filter(Boolean).map(translateText).join(' · ')));
 profile.append(playerPhoto(person),info);row.append(profile,star('players',person,person.id));return row
}
function renderFollowedPlayers(){
 const saved=panel('Followed players'),items=Object.values(followed.players);
 if(!items.length)saved.append(e('p','No players followed yet. Search below and tap the star to follow a player.'));
 else for(const person of items)saved.append(followedPlayerRow(person));
 const finder=panel('Find players'),form=e('form',null,'player-search-form'),label=e('label','Search by player name'),input=e('input');
 input.type='search';input.id='player-search';input.placeholder=translateText('Enter a player name');input.value=playerQuery;input.maxLength=60;input.required=true;label.htmlFor=input.id;
 input.oninput=()=>{playerQuery=input.value};const submit=e('button','Search','action');submit.type='submit';submit.disabled=playerSearchBusy;
 form.append(label,input,submit);const list=e('div',null,'player-search-results');list.setAttribute('aria-live','polite');
 if(playerSearchBusy)list.append(e('p','Searching players…'));
 else if(playerSearchMessage)list.append(e('p',playerSearchMessage,'provider-note'));
 else if(playerResults){if(!playerResults.length)list.append(e('p','No matching players were found.'));else list.append(...playerResults.map(followedPlayerRow))}
 form.onsubmit=async ev=>{
  ev.preventDefault();const query=validPlayerQuery(input.value);
  if(!query){playerSearchMessage='Enter at least two letters of a player name.';playerResults=null;renderFavorites();return}
  const seq=++playerSearchSequence;playerQuery=query;playerSearchBusy=true;playerSearchMessage='';playerResults=null;renderFavorites();
  try{const data=await api('/api/players/search?q='+encodeURIComponent(query),3600000);if(seq!==playerSearchSequence)return;playerResults=data.players||[];playerSearchMessage=data.available?'':'Player search unavailable. Browse club squads instead.'}
  catch(error){if(seq!==playerSearchSequence)return;playerSearchMessage='Player search unavailable. Browse club squads instead.'}
  finally{if(seq===playerSearchSequence){playerSearchBusy=false;if(route[0]==='favorites'&&favoriteTab==='Players')renderFavorites()}}
 };
 finder.append(e('p','Find footballers from leagues covered by your data provider.'),form,list,button('Browse club squads',()=>go('competitions'),'back'));root.append(saved,finder)
}
function renderFavorites(){const stamp=++epoch,bar=tabs(['Games','Teams','Players','Leagues','News'],favoriteTab,t=>{favoriteTab=t;renderFavorites()});setRoot(bar);
if(favoriteTab==='Players'){renderFollowedPlayers();return}
if(favoriteTab==='News'){showNews('/api/news',stamp,true);return}
if(favoriteTab==='Games'){const controls=e('div',null,'subtabs');controls.append(button('All games',()=>{favoriteLive=false;renderFavorites()},favoriteLive?'':'active'),button('Live',()=>{favoriteLive=true;renderFavorites()},favoriteLive?'active':''));root.append(controls);const p=panel('Followed matches'),list=Object.values(followed.matches).filter(m=>!favoriteLive||m.live);if(list.length){const days=Map.groupBy(list,m=>dateOf(new Date(m.utcDate)));for(const [d,ms] of [...days].sort())p.append(e('h3',fullDate(d+'T12:00:00Z')),...chronologicalMatches(ms))}else p.append(e('p','No followed matches in this filter.'));root.append(p);
const clubs=Object.values(followed.teams).slice(0,5);if(clubs.length){const b=button('Load followed clubs’ fixtures',async()=>{b.disabled=true;try{const results=await Promise.allSettled(clubs.map(t=>api('/api/teams/'+t.id+'/matches',300000)));if(stamp!==epoch)return;const unique=new Map();for(const r of results)if(r.status==='fulfilled')for(const m of r.value.matches||[])unique.set(m.id,m);const ms=sortFixtures([...unique.values()].filter(m=>!favoriteLive||m.live));remember(ms);const section=panel('Followed clubs’ fixtures and results');section.append(...(ms.length?chronologicalMatches(ms,true):[e('p','No fixtures returned.') ]));root.append(section)}finally{b.disabled=false}},'action');root.append(b)}return}
const [kind,target]=({Teams:['teams','team'],Players:['players','player'],Leagues:['competitions','competition']})[favoriteTab];const box=panel(favoriteTab),items=Object.values(followed[kind]);if(!items.length)box.append(e('p','Nothing followed yet.'));for(const item of items){const id=kind==='competitions'?compId(item):item.id;const row=e('div',null,'directory-item');row.append(button(name(item),()=>go(target,id)),star(kind,item,id));box.append(row)}root.append(box)}
function newsPanel(d){const p=panel('Football headlines');if(lang==='am')p.append(e('p','Original headlines and article text are provided in their published language.','provider-note'));if(!d.articles?.length)p.append(e('p','No news returned.'));for(const a of d.articles||[]){const card=e('article',null,'news-card'),link=e('a',a.title||'Read article');if(a.title)link.textContent=a.title;if(!/^https?:\/\//i.test(a.link||''))continue;link.href=a.link;link.target='_blank';link.rel='noopener noreferrer';const snippet=e('p');snippet.textContent=a.snippet||'';card.append(e('small',[a.source,a.date].filter(Boolean).join(' · ')),link,snippet);p.append(card)}return p}
async function showNews(path='/api/news',stamp=++epoch,append=false){const placeholder=empty('Loading news…','Fetching published headlines.');if(append)root.append(placeholder);else setRoot(placeholder);try{const d=await api(path,1800000);if(stamp===epoch)placeholder.replaceWith(newsPanel(d))}catch(err){if(stamp===epoch)placeholder.replaceWith(empty('News unavailable',uiError(err.message),()=>showNews(path,stamp,append)))}}
const reports=new Map(),reportFocus=new Map();
function renderReport(data){
 const box=e('div',null,'ai-report');box.append(e('small',data.source||'AI-generated analysis'));
 if(data.note)box.append(e('p',data.note,'provider-note'));const coverage=data.coverage;if(coverage){const covered=Object.entries(coverage).filter(([,v])=>v).map(([k])=>({recentForm:'recent form',headToHead:'head-to-head',standings:'standings',statistics:'statistics',events:'match events',venue:'venue'})[k]);box.append(e('p',covered.length?'Evidence: '+covered.join(' · '):'Limited match facts available','provider-note'))}
 if(data.insights?.length){const highlights=e('section',null,'analysis-highlights');highlights.append(e('h4','Analyst observations'));for(const insight of data.insights){const card=e('article',null,'analysis-card');card.append(e('h5',insight.title),e('p',insight.text));highlights.append(card)}box.append(highlights)}
 for(const line of String(data.text||'').split(/\n+/)){const cleaned=line.replace(/^\s*#{1,6}\s*/,'').replace(/\*\*/g,'').trim();if(!cleaned)continue;const heading=/^#{1,6}\s/.test(line)||/^\*\*[^*]+\*\*\s*$/.test(line);box.append(e(heading?'h4':'p',cleaned))}return box
}
function previewPanel(m){
 const p=panel(upcoming(m)?'Match preview':'Match analysis'),matchKey=m.id+'|'+lang,slot=e('div'),controls=e('div',null,'analysis-focus'),reportLang=lang;
 let focus=reportFocus.get(matchKey)||'story';
 const options=[['story','Match story'],['tactics','Tactical battle'],['form','Form comparison'],['moments','Key moments']];
 const key=()=>matchKey+'|'+focus+'|'+m.status+'|'+JSON.stringify(m.score);
 const url=()=>'/api/matches/'+m.id+'/preview?lang='+reportLang+'&focus='+focus;
 p.append(e('p','Understand how the match unfolded, with evidence-based comparisons and analytical interpretation.'),e('small','Choose an analysis focus'),controls,slot);
 function drawControls(){controls.replaceChildren(...options.map(([value,label])=>{const b=button(label,()=>{focus=value;reportFocus.set(matchKey,focus);drawControls();const current=reports.get(key());if(current)draw(current);else start(false)},value===focus?'active':'');b.setAttribute('aria-pressed',String(value===focus));return b}))}
 function draw(entry){
  slot.replaceChildren();
  if(entry?.data){slot.append(renderReport(entry.data),button(entry.data.fallback?'Retry AI analysis':'Regenerate this analysis',()=>start(true),'action'));return}
  if(entry?.promise){slot.append(e('p','Gathering match context and generating analysis…','provider-note'));const requestedKey=key();entry.promise.then(()=>{if(requestedKey===key()&&slot.isConnected)draw(reports.get(requestedKey))});return}
  if(entry?.error)slot.append(e('p',uiError(entry.error),'provider-note'));slot.append(button('Generate detailed AI analysis',()=>start(false),'action'))
 }
 function start(refresh){const requestedKey=key(),path=url();if(refresh)apiCache.delete(path);const entry={promise:api(path+(refresh?'&refresh=1':''),refresh?0:900000).then(data=>{reports.set(requestedKey,{data})},error=>{reports.set(requestedKey,{error:error.message})})};reports.set(requestedKey,entry);draw(entry)}
 drawControls();draw(reports.get(key()));return p
}
function formPanel(m){const p=panel('Recent form'),grid=e('div',null,'form-grid');p.append(grid);const teams=[m.home,m.away];teams.forEach(t=>{const card=e('div',null,'form-card');card.append(crest(t?.crest,name(t)),e('b',name(t)),e('small','Loading recent results…'));grid.append(card)});(async()=>{const before=new Date(m.utcDate).toISOString().slice(0,10);const values=await Promise.allSettled(teams.map(t=>t?.id?api('/api/teams/'+t.id+'/form?before='+before,900000):Promise.resolve({matches:[]})));for(let i=0;i<teams.length;i++){const team=teams[i],card=grid.children[i],r=values[i];card.lastElementChild.remove();if(r.status==='rejected'){card.append(e('small',uiError(r.reason.message)));continue}const ms=(r.value.matches||[]).filter(x=>Date.parse(x.utcDate)<Date.parse(m.utcDate)&&(x.home?.id===team?.id||x.away?.id===team?.id)&&x.status==='FINISHED'&&Number.isInteger(x.score?.home)&&Number.isInteger(x.score?.away)).sort((a,b)=>Date.parse(b.utcDate)-Date.parse(a.utcDate)).slice(0,5);const chips=e('div',null,'form-chips');for(const x of ms){const h=x.home?.id===team.id;const a=h?x.score.home:x.score.away,b=h?x.score.away:x.score.home;const ch=a===b?'D':a>b?'W':'L';const chip=e('span',ch,'form-'+ch);chip.setAttribute('aria-label',translateText(({W:'Won',D:'Draw',L:'Lost'})[ch]));chip.title=fullDate(x.utcDate)+' · '+name(x.home)+' '+x.score.home+'–'+x.score.away+' '+name(x.away);chips.append(chip)}card.append(e('small',ms.length?'Last '+ms.length+' completed matches · newest first':'No completed results available'),chips)}})();return p}
function back(){return button('‹ Back to matches',()=>go('matches'),'back')}
function fact(label,value){const n=e('div',null,'fact');n.append(e('span',label),e('b',value??'Not available'));return n}
function clubColorsFact(value){
 const colors=clubColorParts(value);if(!colors.length)return fact('Club colors',null);
 const n=e('div',null,'fact'),items=e('b',null,'club-color-list');
 for(const color of colors){const item=e('span',null,'club-color-item');if(color.hex){const chip=e('i',null,'club-color-swatch');chip.style.backgroundColor=color.hex;chip.setAttribute('aria-hidden','true');item.append(chip)}item.append(e('span',color.label,'club-color-name'));items.append(item)}
 n.append(e('span','Club colors'),items);return n;
}
function tabs(names,selected,fn){const bar=e('div',null,'subtabs');bar.setAttribute('role','group');bar.setAttribute('aria-label',translateText('Sections'));for(const t of names){const b=button(t,()=>fn(t),' '+(selected===t?'active':''));b.setAttribute('aria-pressed',String(selected===t));bar.append(b)}return bar}
function club(t){const b=button(null,()=>t?.id&&go('team',t.id),'club');b.append(crest(t?.crest,name(t)),e('span',name(t)));return b}
function profileHeader(obj,subtitle,kind,id){const box=e('section',null,'profile-header'),h=e('div',null,'profile-hero'),info=e('div');info.append(e('h2',name(obj)),e('small',subtitle||''));if(kind==='players'){h.classList.add('player-profile-hero');h.append(playerPhoto(obj,true),info,star(kind,obj,id))}else h.append(crest(obj.crest||obj.emblem,name(obj)),info,star(kind,obj,id));box.append(h);return box}
function table(headers,rows){return renderTable(headers,rows,{document,translate:translateText})}
function teamButton(t){const b=button(null,()=>t?.id&&go('team',t.id),'table-team');b.append(crest(t?.crest,name(t)),e('span',name(t)));return b}
function playerButton(p){const b=button(null,()=>p?.id&&go('player',p.id),'table-team');if(p?.crest||p?.photo)b.append(playerPhoto(p));b.append(e('span',p?.name||'Unknown player'));return b}
function standingsForm(row){const chips=e('div',null,'form-chips standings-form');const recent=row.recentForm||[];const vals=recent.length?recent:String(row.form||'').split(/[, ]+/).filter(x=>['W','D','L'].includes(x)).slice(-5).map(outcome=>({outcome}));for(const item of [...vals].reverse()){const ch=e('span',item.outcome,'form-'+item.outcome);ch.title=item.opponent?item.opponent+' · '+item.score+' · '+fullDate(item.date):translateText(({W:'Won',D:'Draw',L:'Lost'})[item.outcome]);ch.setAttribute('aria-label',translateText(({W:'Won',D:'Draw',L:'Lost'})[item.outcome]));chips.append(ch)}if(!vals.length)chips.textContent='–';return chips}
function standingsPanel(d){const p=panel('Standings');p.dataset.standingsPanel='true';if(d.providerSource)p.append(e('small',d.providerSource,'provider-note'));if(d.coverageWarning)p.append(e('p',d.coverageWarning,'provider-note'));if(d.formCoverageWarning)p.append(e('p',d.formCoverageWarning,'provider-note'));if(d.standingsPending)p.append(e('p','Recent results are reflected in form. Official points and positions are awaiting the provider’s table update.','provider-note'));if(d.formUpdatedAt)p.append(e('small','Form checked '+clock(d.formUpdatedAt)+' EAT'));p.append(e('small','Form: last five completed league matches (newest → oldest)'));const sets=(d.standings||[]).filter(s=>s.type==='TOTAL');for(const s of sets){if(s.group)p.append(e('h3',s.group.replaceAll('_',' ')));p.append(table(['#','Club','P','W','D','L','GD','Pts','Form'],(s.table||[]).map(t=>[t.position,teamButton(t.team),t.playedGames,t.won,t.draw,t.lost,t.goalDifference,t.points,standingsForm(t)])))}if(!sets.length)p.append(e('p','Standings are not provided for this competition.'));return p}
function matchHeader(m,tab,fn){const box=e('section',null,'profile-header'),top=e('div',null,'profile-top');top.append(crest(m.competition?.emblem,m.competition?.name),e('b',m.competition?.name||'Football'),e('span',m.matchday?'Round '+m.matchday:''));const h=e('div',null,'scorehead'),score=e('div',null,'score-core');score.append(e('div',(m.score?.home??'–')+' : '+(m.score?.away??'–'),'scorebig'),clockNode('small',m,isLive(m)?'score-status live':'score-status'),...(isLive(m)?[e('small',displayClock(m)?.source==='DataSportsAPI'?'Match clock from DataSportsAPI':displayClock(m)?.unavailable?'Exact match minute unavailable from the provider':'Provider-reported match time','match-clock-note')]:[]),e('small',fullDate(m.utcDate)+' · '+clock(m.utcDate)+' EAT'),star('matches',m,m.id));score.append(button('Share',async()=>{const url=location.origin+'/#match/'+m.id;try{if(navigator.share)await navigator.share({title:name(m.home)+' vs '+name(m.away),url});else{await navigator.clipboard.writeText(url);alert(translateText('Match link copied'))}}catch{}},'share'));h.append(chanceTeam(club(m.home),m,'home'),score,chanceTeam(club(m.away),m,'away'));box.classList.add('match-profile');box.append(top,h,tabs(['Summary','Events','Lineups','Ratings','Stats','H2H','Table','News'],tab,fn));return box}
function mergeMatch(base,detail){if(!base)return detail;const rank=m=>finished(m)?3:m.live?2:upcoming(m)?1:0;const keep=rank(base)>rank(detail)||(base.lastUpdated&&detail.lastUpdated&&base.lastUpdated>detail.lastUpdated);return {...base,...detail,home:{...base.home,...detail.home},away:{...base.away,...detail.away},...(keep?{status:base.status,score:base.score,minute:base.minute,halfTime:base.halfTime,live:base.live,category:base.category,lastUpdated:base.lastUpdated}:{})}}
function eventPanel(m){const p=panel('Match events');const events=m.events?.length?m.events.map(x=>({min:x.minute,extra:x.extra,text:(x.type==='Goal'?'⚽ ':x.type==='Card'?'▰ ':'⇄ ')+(x.player||'')+' · '+translateText(x.detail||x.type)+' · '+(x.team||'')})).sort((a,b)=>a.min-b.min):[...(m.goals||[]).map(x=>({min:x.minute,extra:x.injuryTime,text:'⚽ '+(x.scorer?.name||translateText('Goal'))+' · '+(x.team?.name||'')})),...(m.bookings||[]).map(x=>({min:x.minute,extra:x.injuryTime,text:'▰ '+(x.player?.name||translateText('Booking'))+' · '+translateText(x.card||'Card')})),...(m.substitutions||[]).map(x=>({min:x.minute,extra:x.injuryTime,text:'⇄ '+(x.playerIn?.name||translateText('Substitute'))+(lang==='am'?' በመተካት ': ' for ')+(x.playerOut?.name||translateText('player'))}))].sort((a,b)=>a.min-b.min);if(!events.length)p.append(e('p','No event timeline available from the provider.'));else if(m.eventsSource)p.append(e('small',m.eventsSource,'provider-note'));for(const x of events){const n=e('div',null,'event');n.append(e('b',(x.min??'–')+(x.extra?'+'+x.extra:'')+"'"),e('span',x.text));p.append(n)}return p}
function ratingBadge(value){const r=validRating(value);return e('span',r===null?'–':r.toFixed(1),'rating-badge'+(r===null?' missing':r>=8?' excellent':r>=7?' good':r>=6?' average':' low'))}
function matchRating(m,player,side){return ratingFor(player,side,m.ratings||[],m.source,m.ratingSource)}
function rememberRatingData(id,data){
 const saved=read('rating-snapshots',{}),key=String(id),prior=saved[key];
 if(data.source&&prior?.source===data.source)data={...data,firstHalf:data.firstHalf||prior.firstHalf||null,fullTime:data.fullTime||prior.fullTime||null};
 if(data.source&&(data.firstHalf||data.fullTime)){delete saved[key];saved[key]={source:data.source,firstHalf:data.firstHalf,fullTime:data.fullTime};for(const k of Object.keys(saved).slice(0,-100))delete saved[k];save('rating-snapshots',saved)}
 return data
}
function ratingsPanel(m){
 const p=panel('Player ratings'),data=m.ratingData||{},tabsBox=e('div',null,'subtabs'),content=e('div');
 let selected=data.phase==='fulltime'||finished(m)?'fulltime':data.phase==='halftime'||data.phase==='first-half'?'firstHalf':'current';
 p.append(tabsBox,content);
 function render(){
  const choices=[['current','Current ratings'],['firstHalf','First half'],['fulltime','Full time']];
  tabsBox.replaceChildren(...choices.map(([key,label])=>{const b=button(label,()=>{selected=key;render()},selected===key?'active':'');b.setAttribute('aria-pressed',String(selected===key));return b}));
  content.replaceChildren();
  const halfLive=!data.firstHalf&&data.phase==='first-half',snap=selected==='firstHalf'?data.firstHalf||(halfLive?{ratings:data.ratings,capturedAt:data.observedAt}:null):selected==='fulltime'?data.fullTime:{ratings:data.ratings,capturedAt:data.observedAt};
  const source=snap?.source||m.ratingSource;
  const rows=rankRatings(snap?.ratings||[]);
  if(!rows.length){
   if(data.coverageWarning)content.append(e('p',uiError(data.coverageWarning),'provider-note'));
   content.append(e('p',!m.live&&!finished(m)?'Player ratings become available after kickoff.':selected==='firstHalf'?'Halftime ratings were not captured for this match.':selected==='fulltime'?'Full-time ratings have not been supplied.':'Player ratings are not supplied for this match.'));return
  }
  const caption=selected==='firstHalf'?(halfLive?'First-half live ratings (provisional).':'Actual halftime ratings.') : selected==='fulltime'?'Final provider-reported ratings.':m.live?'Live ratings may change until full time.':'Latest provider-reported ratings.';
  content.append(e('small',caption),e('p','Ratings supplied by '+(source||'Data provider'),'provider-note'));
  if(snap.capturedAt)content.append(e('p','Rating snapshot: '+fullDate(snap.capturedAt)+' · '+clock(snap.capturedAt)+' EAT','provider-note'));
  const best=rows[0].rating,top=rows.filter(r=>r.rating===best),hero=e('section',null,'rating-hero');
  hero.append(e('h3','Highest rated'),...top.map(r=>{const n=e('div',null,'rating-leader');n.append(playerPhoto(r),e('b',r.name),e('small',r.team||name(m[r.side])),ratingBadge(r.rating));return n}));content.append(hero);
  content.append(table(['#','Player','Club','Rating'],rows.map((r,i)=>[i+1,ratingPlayerReference(r,source)?playerButton(ratingPlayerReference(r,source)):r.name,r.team||name(m[r.side]),ratingBadge(r.rating)])));
 }
 render();return p
}
function lineupPanel(m){
 const panelNode=panel('Starting lineups');
 if(m.lineupSource)panelNode.append(e('small',m.lineupSource,'provider-note'));
 const sides=['home','away'];
 const pitch=e('div',null,'full-pitch');
 const shapeFor=side=>m.formations?.[side]?.split('-').map(Number);
 const full=sides.every(side=>{
  const players=m.lineups?.[side]||[],counts=shapeFor(side);
  return players.length>0&&counts?.every(n=>Number.isInteger(n)&&n>0)&&counts.reduce((a,b)=>a+b,1)===players.length;
 });
 function captainBadge(row){
  if(row.captain!==true)return null;
  const badge=e('span','C','captain-badge');
  badge.title=translateText('Captain');
  badge.setAttribute('aria-label',translateText('Captain'));
  return badge;
 }
 function playerLink(row,className){
  const profile=lineupPlayerReference(row,m.lineupSource||m.source);
  const link=e(profile?'a':'span',null,className);
  if(profile){
   link.href='#player/'+profile.id;
   link.onclick=()=>{
    if(lineupPlayerSnapshots.size>=100)lineupPlayerSnapshots.delete(lineupPlayerSnapshots.keys().next().value);
    lineupPlayerSnapshots.set(profile.id,{profile,matchId:m.id});
   };
  }
  if(className!=='pitch-player'){
   link.append(e('span',row.name));
   const badge=captainBadge(row);if(badge)link.append(badge);
  }
  return link;
 }
 if(full){
  const grid=row=>String(row.grid||'99:99').split(':').map(Number);
  for(const side of sides){
   const players=[...m.lineups[side]].sort((a,b)=>{const [ar,ac]=grid(a),[br,bc]=grid(b);return ar-br||ac-bc});
   const half=e('div',null,'pitch-half '+side),rows=[];
   let offset=0;
   for(const count of [1,...shapeFor(side)]){
    const row=e('div',null,'pitch-row');
    for(const player of players.slice(offset,offset+count)){
     const link=playerLink(player,'pitch-player');
     if(player.photo){const photo=crest(player.photo,player.name);photo.classList.add('portrait');link.append(photo)}
     else link.append(e('b',player.shirtNumber??'•'));
     const label=e('span',player.name,'pitch-player-label');
     const badge=captainBadge(player);if(badge)label.append(badge);
     link.append(label);
     const rating=matchRating(m,player,side);if(rating!==null)link.append(ratingBadge(rating));
     row.append(link);
    }
    offset+=count;rows.push(row);
   }
   if(side==='away')rows.reverse();
   half.append(e('small',name(m[side])+' · '+m.formations[side]),...rows);
   pitch.append(half);
  }
  panelNode.append(pitch);
 }else for(const side of sides){
  const players=m.lineups?.[side]||[];
  panelNode.append(e('h3',name(m[side])+' · '+(m.formations?.[side]||translateText('Formation unavailable'))));
  panelNode.append(players.length?table(['#','Player','Position','Rating'],players.map(x=>[x.shirtNumber,playerLink(x,'lineup-player-link'),x.position,ratingBadge(matchRating(m,x,side))])):e('p','Confirmed lineup unavailable.'));
 }
 for(const side of sides){
  const substitutes=m.substitutes?.[side]||[];
  if(substitutes.length)panelNode.append(e('h3',name(m[side])+' substitutes'),table(['#','Player','Rating'],substitutes.map(x=>[x.number,playerLink(x,'lineup-player-link'),ratingBadge(matchRating(m,x,side))])));
 }
 return panelNode;
}
function matchReferee(m){return m.referees?.find(referee=>referee.type==='REFEREE'&&referee.name)?.name}
function matchInformation(m){
 const notes=panel('Match information');
 notes.append(fact('Competition',m.competition?.name),fact('Date',fullDate(m.utcDate)),fact('Kickoff',clock(m.utcDate)+' EAT'));
 if(m.venue)notes.append(fact('Venue',m.venue));
 if((isLive(m)||finished(m))&&m.halfTime?.home!=null&&m.halfTime?.away!=null)notes.append(fact('Half-time',m.halfTime.home+' : '+m.halfTime.away));
 const referee=matchReferee(m);
 if(referee)notes.append(fact('Referee',referee));
 return notes;
}
async function addMatchInformation(m,notes,stamp){
 try{
  const details=await api('/api/matches/'+m.id+'/rich?view=summary',300000);
  if(stamp!==epoch)return;
  const next={...m,venue:m.venue||details.venue,referees:matchReferee(m)?m.referees:details.referees||m.referees};
  if(!next.venue&&!matchReferee(next))return;
  matchStore.set(next.id,next);
  notes.replaceWith(matchInformation(next));
 }catch{/* The match remains visible when a detail feed is unavailable. */}
}
function statsPanel(m){const p=panel('Match statistics'),a=m.statistics?.home||{},b=m.statistics?.away||{};let count=0;for(const k of Object.keys(a)){if(a[k]==null||b[k]==null)continue;const x=parseFloat(a[k]),y=parseFloat(b[k]);if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0)continue;count++;const item=e('div',null,'stat-item'),labels=e('div',null,'stat-labels'),bar=e('div',null,'stat-bar');labels.append(e('b',a[k]),e('span',k),e('b',b[k]));const home=e('progress'),away=e('progress');home.max=away.max=x+y||1;home.value=x;away.value=y;home.setAttribute('aria-label',name(m.home)+' '+translateText(k));away.setAttribute('aria-label',name(m.away)+' '+translateText(k));bar.append(home,away);item.append(labels,bar);p.append(item)}if(!count)p.append(e('p','No detailed statistics supplied for this fixture.'));else p.append(e('small',m.statisticsSource||m.source||'Football-data.org'));return p}
async function enrich(m,tab='Summary'){const view=({Events:'events',Stats:'stats',Lineups:'lineups'})[tab]||'all';const d=await api('/api/matches/'+m.id+'/rich?view='+view,m.live||Math.abs(Date.parse(m.utcDate)-Date.now())<90*60000?60000:300000);const result={...m,...d,coverageWarning:d.coverageWarning||null,venue:d.venue||m.venue,referees:matchReferee(d)?d.referees:m.referees,lineups:{...d.lineups},statistics:{...d.statistics},formations:{...d.formations}};if(m.clockSource==='DataSportsAPI'){for(const k of ['status','category','live','score','periodClock','clockSource','providerMinute','providerSeconds','providerExtra','providerPhase','providerTicking','providerObservedAt','providerPeriodEnd','minute'])result[k]=m[k]}if(d.coverageWarning){for(const k of ['providerMinute','providerSeconds','providerExtra','providerPhase','providerTicking','providerObservedAt','providerPeriodEnd'])if(m.clockSource!=='DataSportsAPI')result[k]=null;for(const k of ['events','goals','bookings','substitutions'])if(!d[k]?.length&&m[k]?.length)result[k]=m[k];if(m.source)result.source=m.source}for(const side of ['home','away']){if(!d.lineups?.[side]?.length)result.lineups[side]=m.lineups?.[side]||[];if(!Object.keys(d.statistics?.[side]||{}).length)result.statistics[side]=m.statistics?.[side]||{};if(!d.formations?.[side])result.formations[side]=m.formations?.[side]}return result}
async function showMatch(id,tab='Summary'){activeTab=tab;const stamp=++epoch;let m=matchStore.get(/^\d+$/.test(id)?Number(id):id)||followed.matches[id];const draw=()=>{if(stamp!==epoch)return;const h=matchHeader(m,tab,t=>showMatch(id,t));setRoot(back(),h);return h};if(m)draw();else setRoot(back(),empty('Loading match…','Fetching details.'));try{const d=await api('/api/matches/'+id,30000);if(stamp!==epoch)return;m=mergeMatch(m,d);matchStore.set(m.id,m);draw()}catch(err){if(stamp!==epoch)return;if(!m){setRoot(back(),empty('Match unavailable',uiError(err.message),()=>showMatch(id,tab)));return}draw();root.append(empty('Additional match data unavailable',uiError(err.message)))}
if(stamp!==epoch)return;if(['Events','Lineups','Stats'].includes(tab)||m.live||(tab==='Summary'&&finished(m))){const loadingBox=empty('Loading enhanced data…','Checking enhanced football data coverage.');root.append(loadingBox);try{m=await enrich(m,tab);if(stamp===epoch){matchStore.set(m.id,m);draw()}}catch(error){if(stamp===epoch)root.append(e('p',uiError(error.message),'provider-note'))}finally{loadingBox.remove()}if(stamp!==epoch)return}if(m.status==='PAUSED'&&!['Lineups','Ratings'].includes(tab))api('/api/matches/'+id+'/ratings',60000).then(d=>rememberRatingData(id,d)).catch(()=>{});
 if(['Lineups','Ratings'].includes(tab)&&(m.live||finished(m))){
  const loadingRating=e('p','Loading player ratings…','provider-note');root.append(loadingRating);try{const d=rememberRatingData(id,await api('/api/matches/'+id+'/ratings',m.live?60000:300000));if(stamp!==epoch)return;m={...m,ratings:rankRatings(d.ratings||[]),ratingSource:d.source,ratingData:d};matchStore.set(m.id,m)}catch{if(stamp!==epoch)return}finally{loadingRating.remove()}
 }
 if(m.coverageWarning&&['Summary','Events','Lineups','Stats','Ratings'].includes(tab)){
 const warning=e('div',null,'provider-note match-coverage');warning.append(e('p',uiError(m.coverageWarning)),button('Retry match data',()=>{for(const path of ['/api/matches/'+id,'/api/matches/'+id+'/rich?view=all','/api/matches/'+id+'/rich?view=events','/api/matches/'+id+'/rich?view=stats','/api/matches/'+id+'/rich?view=lineups','/api/matches/'+id+'/ratings'])apiCache.delete(path);showMatch(id,tab)},'action'));root.append(warning)
 }
 if(tab==='News'){showNews('/api/matches/'+id+'/news',stamp,true);return}if(tab==='Summary'){const info=matchInformation(m);root.append(info,previewPanel(m),formPanel(m),eventPanel(m));if(finished(m)||m.live)root.append(statsPanel(m));else if(!m.venue||!matchReferee(m))addMatchInformation(m,info,stamp)}else if(tab==='Events')root.append(eventPanel(m));else if(tab==='Lineups')root.append(lineupPanel(m));else if(tab==='Ratings')root.append(ratingsPanel(m));else if(tab==='Stats')root.append(statsPanel(m));else if(tab==='H2H'||tab==='Table'){try{const d=await api(tab==='H2H'?'/api/matches/'+id+'/head2head':'/api/standings/'+compId(m.competition),0);if(stamp!==epoch)return;if(tab==='Table')root.append(standingsPanel(d));else{remember(d.matches||[]);const p=panel('Previous meetings');p.append(...((d.matches||[]).length?d.matches.map(matchRow):[e('p','No previous meetings available.')]));root.append(p)}}catch(err){if(stamp===epoch)root.append(empty(tab+' unavailable',uiError(err.message)))}}}
function leagueFixturePanel(matches){
 const section=e('section',null,'league-fixture-list'),filters=['Today','Upcoming','Finished'];
 function draw(filter,focus=false){
  const controls=tabs(filters,filter,next=>draw(next,true));
  const fixtures=leagueFixtures(matches,filter);
  const heading=filter==='Today'?'Today’s upcoming matches':filter==='Upcoming'?'Upcoming fixtures':'Finished matches';
  const emptyTitle=filter==='Today'?'No upcoming matches today':filter==='Upcoming'?'No upcoming fixtures':'No finished matches';
  section.replaceChildren(controls,e('h2',heading),...(fixtures.length?chronologicalMatches(fixtures,true):[e('p',emptyTitle,'empty')]));
  if(focus)controls.querySelector('[aria-pressed="true"]')?.focus();
 }
 draw('Today');
 return section;
}
async function showCompetition(id,tab='Table'){activeTab=tab;const stamp=++epoch;let c=compStore.get(String(id))||directory.find(x=>String(compId(x))===id||x.code===id)||popular.find(x=>x.code===id)||followed.competitions[id]||{id,name:'Competition'};const h=profileHeader(c,c.area?.name||'Football competition','competitions',compId(c));h.append(tabs(/^(sm|hl|ds)-/.test(id)?['Table','Fixtures','Clubs']:['Table','Fixtures','Top scorers','Clubs'],tab,t=>showCompetition(id,t)));setRoot(back(),h,button('Search leagues',openLeagueSearch,'league-profile-search action'),empty('Loading '+tab+'…','Fetching competition data.'));try{const suffix={Table:'/api/standings/'+id,Fixtures:'/api/competitions/'+id+'/matches','Top scorers':'/api/competitions/'+id+'/scorers',Clubs:'/api/competitions/'+id+'/teams'}[tab];const d=await api(suffix,tab==='Table'?0:300000);if(stamp!==epoch)return;root.lastElementChild.remove();if(tab==='Table')root.append(standingsPanel(d));else if(tab==='Fixtures'){if(d.coverageWarning)root.append(e('p',d.coverageWarning,'provider-note'));remember(d.matches||[]);root.append(leagueFixturePanel(d.matches||[]))}else if(tab==='Top scorers'){const p=panel('Top scorers');if(!d.scorers?.length)p.append(e('p','No scorer data available.'));else p.append(table(['#','Player','Club','Goals','Assists'],(d.scorers||[]).map((x,i)=>[i+1,playerButton(x.player),teamButton(x.team),x.goals,x.assists])));root.append(p)}else{const p=panel('Clubs'),grid=e('div',null,'clubgrid');for(const t of d.teams||[]){teamStore.set(t.id,t);grid.append(teamButton(t))}p.append(grid);root.append(p)}}catch(err){if(stamp===epoch){root.lastElementChild.remove();root.append(empty(tab+' unavailable',uiError(err.message),()=>showCompetition(id,tab)))}}}
function coachDisplay(t){const status=t.coachVerification?.status;if(['conflicting','baseline-conflict'].includes(status))return 'Conflicting reports — verification pending';if(['baseline-only','expired-contract','unavailable'].includes(status))return 'Not confirmed';return t.coach?.name}
async function showTeam(id,tab='Overview'){activeTab=tab;const stamp=++epoch;setRoot(back(),empty('Loading club…','Fetching team profile.'));try{const t=await api('/api/teams/'+id,0);if(stamp!==epoch)return;if(t.coverageWarning)activeTab=tab='Overview';teamStore.set(t.id,t);const h=profileHeader(t,t.area?.name,'teams',id);h.append(tabs(t.coverageWarning||/^(sm|af)-/.test(id)?['Overview']:['Overview','Squad','Matches'],tab,x=>showTeam(id,x)));setRoot(back(),h);const p=panel(tab);if(tab==='Overview'){if(t.coverageWarning)p.append(e('p',t.coverageWarning,'provider-note'));if(!t.coverageWarning||t.clubFactsSources)p.append(fact('Founded',t.founded),fact('Venue',t.venue),fact(t.coachVerification?.status==='last-verified'?'Last verified head coach':'Head coach',coachDisplay(t)),clubColorsFact(t.clubColors));if(t.clubFactsSources){const sources=e('p','Club facts','provider-note');for(const entry of t.clubFactsSources){const link=e('a',' · '+entry.label);link.href=entry.url;link.target='_blank';link.rel='noopener noreferrer';sources.append(link)}p.append(sources)}if(t.profileSource)p.append(e('p','Club profile supplied by '+t.profileSource,'provider-note'));const v=t.coachVerification;if(v){const note=e('p',null,'provider-note');const messages={'last-verified':translateText('Coach listing verified on')+' '+v.verifiedOn,'official-announcement':'Official appointment effective '+v.effectiveFrom+' · source checked '+v.verifiedOn,'conflicting':'Official appointment: '+v.lastVerified+' ('+v.effectiveFrom+'). The provider reports a different coach; current status needs confirmation.','baseline-only':'Season-list reference: '+v.lastVerified+' (entries through '+v.baselineDate+'). Current coach not confirmed.','baseline-agreement':'Provider agrees with the season manager list (entries through '+v.baselineDate+'); current appointment has not been independently re-confirmed.','baseline-conflict':'Season-list reference: '+v.lastVerified+' (entries through '+v.baselineDate+'). Provider disagrees; current coach needs confirmation.','expired-contract':'The provider lists an expired contract. Current coach not confirmed.','unavailable':'No coach information supplied.','provider-reported':'Coach information is provider-reported and may lag behind official appointments.'};note.append(e('span',messages[v.status]||messages['provider-reported']));if(v.sourceUrl){const link=e('a',' · '+v.source);link.href=v.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';note.append(link)}p.append(note)}for(const c of t.runningCompetitions||[])p.append(leagueLink(c))}else if(tab==='Squad'){if(/^(ds|hl)-/.test(id)){const d=await api('/api/teams/'+id+'/squad',0);if(stamp!==epoch)return;t.squad=d.squad||[]}if(!t.squad?.length)p.append(empty('Squad unavailable','Squad unavailable from the connected providers.',()=>showTeam(id,'Squad')));else p.append(table(['#','Player','Position','Nationality'],(t.squad||[]).map((x,i)=>[i+1,playerButton(x),x.position,x.nationality])))}else{const d=await api('/api/teams/'+id+'/matches',300000);if(stamp!==epoch)return;remember(d.matches||[]);p.append(e('p','Recent and upcoming fixtures · earliest kickoff first · East Africa Time','fixture-order-note'));p.append(...(d.matches?.length?chronologicalMatches(d.matches,true):[e('p','No matches available.')]))}root.append(p)}catch(err){if(stamp===epoch)setRoot(back(),empty('Club data unavailable',uiError(err.message),()=>showTeam(id,tab)))}}
function playerStatisticsPanel(data,position,retry){
 const panelNode=panel('Player statistics');
 const role=String(position||data.position||'').toLowerCase();
 const keeper=/^(g|gk|goalkeeper|keeper)$/.test(role),defender=/^(d|df|defender|defence|defense|.*back)$/.test(role);
 const columns=keeper?[['Clean sheets','cleanSheets'],['Saves','saves']]:[['Goals','goals'],['Assists','assists']];
 if(defender)columns.push(['Clean sheets','cleanSheets']);
 const number=value=>value??'—';
 let sections=0;
 const groups=[['Club statistics',data.club],['National-team statistics',data.national],['Other competition statistics',data.other]];
 if(data.source)panelNode.append(e('small',data.source,'provider-note'));
 if(data.historyFrom)panelNode.append(e('p','Provider history starts '+data.historyFrom,'provider-note'));
 for(const [heading,rows] of groups){
  const nationals=heading==='National-team statistics'?data.nationalTeams||[]:[];
  if(!rows?.length&&!nationals.length)continue;
  sections++;
  panelNode.append(e('h3',heading));
  if(nationals.length){
   panelNode.append(e('p','National-team career totals','provider-note'));
   panelNode.append(table(keeper?['Team','Appearances']:['Team','Appearances','Goals'],nationals.map(row=>keeper?[name(row.team),number(row.appearances)]:[name(row.team),number(row.appearances),number(row.goals)])));
  }
  if(rows?.length){
   panelNode.append(table(['Season','Team','Competition','Appearances',...columns.map(([label])=>label)],rows.map(row=>[row.season,name(row.team),row.competition,number(row.statistics.appearances),...columns.map(([,key])=>number(row.statistics[key]))])));
  }
 }
 if(!sections)panelNode.append(e('p',data.coverageWarning||'No competition statistics supplied.','provider-note'));
 else if(data.coverageWarning)panelNode.append(e('p',data.coverageWarning,'provider-note'));
 if(sections&&data.coverageWarning)panelNode.append(button('Try again',retry,'action'));
 return panelNode;
}
async function showPlayer(id){
 const stamp=++epoch,snapshot=lineupPlayerSnapshots.get(id);
 const backButton=()=>snapshot?button('‹ Back to lineups',()=>go('match',snapshot.matchId,'lineups'),'back'):back();
 const showProfile=(p,warning)=>{
  const h=profileHeader(p,p.nationality,'players',id),facts=panel('Player information');
  const fields=[['Date of birth',p.dateOfBirth],['Nationality',p.nationality],['Position',p.position],['Shirt number',p.shirtNumber]];
  if(p.heightCm)fields.push(['Height',p.heightCm+' cm']);
  for(const [label,value] of fields){
   if(value!=null&&value!=='')facts.append(fact(label,value));
  }
  if(p.currentTeam)facts.append(e('h3','Current club'),p.currentTeam.id?teamButton(p.currentTeam):e('p',name(p.currentTeam)));
  if(p.nationalTeam)facts.append(e('h3','National team'),p.nationalTeam.id?teamButton(p.nationalTeam):e('p',name(p.nationalTeam)));
  if(warning)facts.append(e('p',warning,'provider-note'),button('Try again',()=>showPlayer(id),'action'));
  setRoot(backButton(),h,...(facts.children.length>1?[facts]:[]));
 };
 if(snapshot)showProfile(snapshot.profile);
 else setRoot(backButton(),empty('Loading player…','Fetching player profile.'));
 let profile;
 try{
  const p=await api('/api/players/'+id,300000);if(stamp!==epoch)return;
  profile={...snapshot?.profile,...p,crest:p.crest||snapshot?.profile?.crest,position:p.position||snapshot?.profile?.position,shirtNumber:p.shirtNumber??snapshot?.profile?.shirtNumber,heightCm:p.heightCm??snapshot?.profile?.heightCm};
  showProfile(profile);
 }catch(error){
  if(stamp!==epoch)return;
  if(!snapshot){setRoot(backButton(),empty('Player profile unavailable',uiError(error.message),()=>showPlayer(id)));return}
  profile=snapshot.profile;showProfile(profile,uiError(error.message));
 }
 const pending=empty('Loading player statistics…','Fetching club and national-team statistics.');
 root.append(pending);
 try{
  const data=await api('/api/players/'+id+'/statistics',300000);if(stamp!==epoch)return;
  pending.replaceWith(playerStatisticsPanel(data,profile.position,()=>showPlayer(id)));
 }catch(error){
  if(stamp===epoch)pending.replaceWith(empty('Player statistics unavailable',uiError(error.message),()=>showPlayer(id)));
 }
}
function navigate(preserve=false){++epoch;loading=false;route=location.hash.slice(1).split('/').map(s=>{try{return decodeURIComponent(s)}catch{return s}});if(!['matches','live','news','competitions','favorites','match','competition','team','player'].includes(route[0]))route=['matches'];if((['match','competition','team','player'].includes(route[0])&&!route[1])||(route.length>1&&!/^(\d+|(?:sm|af|hl|ds)-\d+|[A-Z0-9]{2,5})$/.test(route[1])))route=['matches'];const [v,id]=route;document.querySelectorAll('[data-nav]').forEach(b=>{const selected=b.dataset.nav===v||(v==='competition'&&b.dataset.nav==='competitions')||(v==='match'&&b.dataset.nav==='matches');b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});$('page-title').textContent=translateText(({matches:'Football',competitions:'Competitions',favorites:'Following',live:'Live football',news:'Football news',match:'Match centre',competition:'Competition',team:'Club profile',player:'Player profile'})[v]);$('connection').hidden=!['matches','live'].includes(v);if(!['matches','live'].includes(v))updateContext();$('day-controls').hidden=!['matches','live'].includes(v);document.querySelector('.search-bar').hidden=!['matches','live'].includes(v);$('league-search-area').hidden=v!=='competitions';if(!preserve){$('search').value='';$('league-search').value=''}if(v==='matches'||v==='live'){if(!preserve){filter=v==='live'?'live':'all';if(v==='live')day=dateOf()}renderDates();if(preserve&&loadedDay===day)renderMatches();else loadMatches()}else if(v==='news')showNews();else if(v==='competitions')renderDirectory();else if(v==='favorites')renderFavorites();else if(v==='match')showMatch(id,preserve?activeTab||'Summary':route[2]==='lineups'?'Lineups':'Summary');else if(v==='competition')showCompetition(id,preserve?activeTab||'Table':'Table');else if(v==='team')showTeam(id,preserve?activeTab||'Overview':'Overview');else if(v==='player')showPlayer(id);if(!preserve)window.scrollTo(0,0)}
function applyLang(){
 document.documentElement.lang=lang;
 for(const n of document.querySelectorAll('[data-i]'))n.textContent=translateText(n.dataset.i);
 for(const attr of ['aria-label','title','placeholder'])for(const n of document.querySelectorAll('[data-i-'+attr+']'))n.setAttribute(attr,translateText(n.getAttribute('data-i-'+attr)));
 $('locale').textContent=lang==='am'?'EN':'አማ';$('locale').setAttribute('aria-label',lang==='am'?'ወደ እንግሊዝኛ ቀይር':'Switch to Amharic');
 $('connection').textContent=translateText(connectionLabel);
}
function drawDirectorySidebar(){
 $('countries').replaceChildren(...(directory.length?countryGroups(directory).map(([area,cs])=>{const box=e('details',null,'country');box.append(e('summary',area),...cs.map(leagueLink));return box}):[e('p','Directory unavailable.')]));
 $('popular').replaceChildren(...popular.map(c=>leagueLink(directory.find(x=>x.code===c.code)||c)));
}
$('locale').onclick=()=>{lang=lang==='am'?'en':'am';save('lang',lang);applyLang();drawDirectorySidebar();updateContext();navigate(true);tick()};applyLang();
document.body.classList.toggle('dark',read('dark',true));$('theme').setAttribute('aria-pressed',String(document.body.classList.contains('dark')));$('theme').onclick=()=>{const dark=document.body.classList.toggle('dark');save('dark',dark);$('theme').setAttribute('aria-pressed',String(dark))};
document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>go(b.dataset.nav));document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;renderDates();if(!loading)renderMatches()});$('prev').onclick=()=>chooseDate(shift(day,-7));$('next').onclick=()=>chooseDate(shift(day,7));$('date').onchange=()=>{if($('date').value)chooseDate($('date').value)};$('refresh').onclick=()=>loadMatches();$('search').oninput=()=>{if(['matches','live'].includes(route[0])&&!loading)renderMatches();else if(route[0]==='competitions')renderDirectory()};$('clear-search').onclick=()=>{$('search').value='';$('search').dispatchEvent(new Event('input'))};function openLeagueSearch(){go('competitions');setTimeout(()=>$('league-search').focus(),0)}$('league-search-nav').onclick=openLeagueSearch;$('league-search').oninput=renderDirectory;$('clear-league-search').onclick=()=>{$('league-search').value='';renderDirectory();$('league-search').focus()};document.querySelectorAll('[data-league-query]').forEach(b=>b.onclick=()=>{$('league-search').value=b.dataset.leagueQuery;renderDirectory()});$('refresh-leagues').onclick=()=>{apiCache.delete('/api/competitions');loadDirectory(true)};$('popular').replaceChildren(...popular.map(leagueLink));document.querySelector('.skip-link').onclick=ev=>{ev.preventDefault();$('main-content').focus();$('main-content').scrollIntoView({block:'start'})};window.addEventListener('hashchange',()=>{navigate();$('page-title').focus({preventScroll:true})});navigate();loadDirectory();
let tableRefreshing=false;
async function refreshVisibleTable(){const panel=root.querySelector('[data-standings-panel]');if(!panel||tableRefreshing||document.hidden)return;const stamp=epoch;const id=route[0]==='competition'?route[1]:route[0]==='match'?compId(matchStore.get(/^\d+$/.test(route[1])?Number(route[1]):route[1])?.competition):null;if(!id)return;tableRefreshing=true;try{const d=await api('/api/standings/'+id,0);if(stamp===epoch&&panel.isConnected)panel.replaceWith(standingsPanel(d))}catch{}finally{tableRefreshing=false}}
setInterval(refreshVisibleTable,60000);
function tick(){paintChances();$('clock').textContent=clock(new Date());for(const node of document.querySelectorAll('[data-match-clock]')){const m=clockMatches.get(node.dataset.matchClock);if(!m)continue;const v=displayClock(m);if(v){const label=translateText(v.label);if(node.textContent!==label)node.textContent=label;node.classList.toggle('estimated-clock',v.estimated);node.title=translateText(clockTitle(v));const note=node.parentElement?.querySelector('.match-clock-note');if(note)note.textContent=translateText(v.source==='DataSportsAPI'?'Match clock from DataSportsAPI':v.unavailable?'Exact match minute unavailable from the provider':'Provider-reported match time')}}}tick();let matchRefreshPending=false;setInterval(tick,1000);setInterval(pollLiveChances,CHANCE_POLL);setInterval(()=>{if(!document.hidden&&!loading&&['matches','live'].includes(route[0])&&day===dateOf())loadMatches(true)},60000);setInterval(()=>{if(!document.hidden&&!matchRefreshPending&&route[0]==='match'&&(()=>{const m=matchStore.get(/^\d+$/.test(route[1])?Number(route[1]):route[1]);return m?.live||(activeTab==='Lineups'&&m&&upcoming(m)&&Date.parse(m.utcDate)-Date.now()<90*60000)})()){matchRefreshPending=true;showMatch(route[1],activeTab).finally(()=>{matchRefreshPending=false})}},30000);
if('serviceWorker'in navigator){
 navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
  let checked=0;const update=()=>{if(!document.hidden&&Date.now()-checked>=60000){checked=Date.now();reg.update().catch(()=>{})}};
  update();document.addEventListener('visibilitychange',update);setInterval(update,300000);
 }).catch(()=>{});
}let installPrompt;window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();installPrompt=ev;$('install').hidden=false});$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true}};
