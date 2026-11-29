// A reported live time is a snapshot. Interpolation is an estimate, not official data.
const active=m=>m.category?m.category==='live':Boolean(m.live);
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
function reading(m){
  if(Number.isFinite(m.providerMinute)){
    const minute=m.providerMinute,second=Number.isFinite(m.providerSeconds)?m.providerSeconds:0;
    const extra=Number.isFinite(m.providerExtra)?m.providerExtra:0;
    return {minute,second,extra,phase:m.providerPhase??m.status,key:'p:'+minute+':'+second+':'+extra+':'+(m.providerPhase??m.status),reportedSeconds:Number.isFinite(m.providerSeconds)};
  }
  if(Number.isFinite(m.minute))return {minute:m.minute,second:0,extra:0,phase:m.status,key:'f:'+m.minute+':'+m.status,reportedSeconds:false};
  return null;
}
// Preserve the original observation time when a refresh returns exactly the same reading.
export function syncClockSnapshot(match,previous,now=Date.now()){
  if(!active(match)||match.status==='PAUSED'||match.providerPhase==='HT'||match.status==='PENALTY_SHOOTOUT')return null;
  const r=reading(match);if(!r)return null;
  return previous?.key===r.key?previous:{...r,at:now};
}
export function liveMatchClock(match,now=Date.now(),snapshot=null){
  if(!active(match))return null;
  if(match.status==='PAUSED'||match.providerPhase==='HT')return {label:'HT',estimated:false};
  if(match.status==='PENALTY_SHOOTOUT')return {label:'PEN',estimated:false};
  const r=reading(match);
  if(r){
    const elapsed=snapshot?.key===r.key?Math.max(0,Math.floor((now-snapshot.at)/1000)):0;
    const kickoff=Date.parse(match.utcDate);
    if(elapsed>180*60||(Number.isFinite(kickoff)&&now-kickoff>3*3600000))return {label:'LIVE',estimated:false};
    if(!elapsed)return {label:r.reportedSeconds?fmt(r.minute*60+r.second):r.minute+(r.extra?'+'+r.extra:'')+'′',estimated:false};
    // If a provider explicitly reports added time, keep it visible rather than claiming a new phase.
    const total=(r.minute+r.extra)*60+r.second+elapsed;
    const end=match.status==='EXTRA_TIME'?120*60:90*60;
    return {label:'~'+(total>=end?Math.floor(end/60)+'+'+fmt(total-end):fmt(total)),estimated:true};
  }
  if(match.status==='EXTRA_TIME')return {label:'ET',estimated:false};
  const kickoff=Date.parse(match.utcDate);
  if(!Number.isFinite(kickoff)||now<kickoff||now-kickoff>3*3600000)return {label:'LIVE',estimated:false};
  const elapsed=Math.floor((now-kickoff)/1000);
  if(elapsed>=45*60&&elapsed<60*60)return {label:'~HT '+fmt(elapsed-45*60),estimated:true};
  const gameSeconds=elapsed<45*60?elapsed:elapsed-15*60;
  return {label:'~'+(gameSeconds>=90*60?'90+'+fmt(gameSeconds-90*60):fmt(gameSeconds)),estimated:true};
}

// Keep the visible game clock monotonic while a match remains in the same live period.
// A lower provider reading is shown as a synchronization note, not as a backwards jump.
function clockSeconds(label){
  const m=String(label||'').match(/^~?(\d+)(?:\+(\d+)(?::(\d+))?|:(\d+)|′)$/);
  if(!m)return null;
  return Number(m[1])*60+(m[2]?Number(m[2])*60+Number(m[3]||0):Number(m[4]||0));
}
export function monotonicClock(match,value,previous=null){
  if(!active(match)||!value)return {value,state:null};
  const confirmedBreak=!value.estimated&&['HT','PEN','ET'].includes(value.label);
  if(confirmedBreak)return {value,state:null};
  const n=clockSeconds(value.label);
  if(n==null)return {value,state:previous};
  if(previous&&n<previous.seconds){
    const label='~'+(previous.seconds>=90*60&&match.status!=='EXTRA_TIME'?'90+'+fmt(previous.seconds-90*60):fmt(previous.seconds));
    return {value:{label,estimated:true,correction:value.label},state:previous};
  }
  return {value,state:{seconds:n}};
}
