import {EAT} from './wall-clock.js';

// Stable chronological order, independent of the order in which providers respond.
export function sortFixtures(matches){
  const time=m=>{const t=Date.parse(m.utcDate);return Number.isFinite(t)?t:Infinity};
  const league=m=>String(m.competition?.name||'');
  return [...matches].sort((a,b)=>(time(a)-time(b)||0)||league(a).localeCompare(league(b))||String(a.home?.name||'').localeCompare(String(b.home?.name||''))||String(a.id).localeCompare(String(b.id)));
}
export function kickoffGroups(matches){
  const groups=new Map();
  for(const m of sortFixtures(matches)){const t=Date.parse(m.utcDate),key=Number.isFinite(t)?new Date(Math.floor(t/60000)*60000).toISOString():'unknown';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m)}
  return [...groups].map(([kickoff,fixtures])=>({kickoff,fixtures}));
}

const eatDate = new Intl.DateTimeFormat('en-CA',{timeZone:EAT,year:'numeric',month:'2-digit',day:'2-digit'});
const futureStatuses = new Set(['TIMED','SCHEDULED']);
const completedStatuses = new Set(['FINISHED','AWARDED']);

export function leagueFixtures(matches, filter='Today', now=Date.now()){
  if(filter==='Finished')return sortFixtures(matches.filter(match=>completedStatuses.has(match.status)));
  const today=eatDate.format(now);
  return sortFixtures(matches.filter(match=>{
    const kickoff=Date.parse(match.utcDate);
    return kickoff>now && futureStatuses.has(match.status) &&
      (filter==='Upcoming'||eatDate.format(kickoff)===today);
  }));
}
