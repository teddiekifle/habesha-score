// Fallback clock: transparent estimate, never a confirmed match state.
export function liveMatchClock(match,now=Date.now()){
  const active=match.category?match.category==='live':Boolean(match.live);
  if(!active)return null;
  if(match.status==='PAUSED'||match.providerPhase==='HT')return {label:'HT',estimated:false};
  if(match.status==='PENALTY_SHOOTOUT')return {label:'PEN',estimated:false};
  if(Number.isFinite(match.providerMinute)){
    const m=match.providerMinute;
    const text=Number.isFinite(match.providerSeconds)?m+':'+String(match.providerSeconds).padStart(2,'0'):m+(match.providerExtra?'+'+match.providerExtra:'')+'′';
    return {label:text,estimated:false};
  }
  if(Number.isFinite(match.minute))return {label:match.minute+'′',estimated:false};
  if(match.status==='EXTRA_TIME')return {label:'ET',estimated:false};
  const kickoff=Date.parse(match.utcDate);
  if(!Number.isFinite(kickoff)||now<kickoff||now-kickoff>3*3600000)return {label:'LIVE',estimated:false};
  const elapsed=Math.floor((now-kickoff)/1000);
  if(elapsed>=45*60&&elapsed<60*60)return {label:'~HT',estimated:true};
  const gameSeconds=elapsed<45*60?elapsed:elapsed-15*60;
  if(gameSeconds>=90*60)return {label:'~90+',estimated:true};
  return {label:'~'+Math.floor(gameSeconds/60)+':'+String(gameSeconds%60).padStart(2,'0'),estimated:true};
}
