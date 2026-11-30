// Match time is provider data. Wall-clock elapsed time cannot establish the
// actual kickoff, length of halftime, interruptions or stoppage time.
const active=m=>m.category?m.category==='live':Boolean(m.live);
const validMinute=n=>Number.isInteger(n)&&n>=0&&n<=180;
const validSecond=n=>Number.isInteger(n)&&n>=0&&n<60;
const validExtra=n=>Number.isInteger(n)&&n>0&&n<=60;
const paused=m=>m.status==='PAUSED'||['HT','HALF_TIME'].includes(m.providerPhase);
function reading(m){
 const c=m.periodClock;if(c&&Number.isFinite(c.observedAt))return {key:'period:'+c.start+':'+c.observedAt};
 if(validMinute(m.providerMinute)){
  const minute=m.providerMinute,second=validSecond(m.providerSeconds)?m.providerSeconds:null,extra=validExtra(m.providerExtra)?m.providerExtra:null;
  const ticking=m.source==='Sportmonks'&&m.providerTicking===true&&second!==null;
  const end=Number.isInteger(m.providerPeriodEnd)&&[45,90,105,120].includes(m.providerPeriodEnd)?m.providerPeriodEnd:null;
  return {minute,second,extra,ticking,end,key:['p',minute,second,extra,m.providerPhase??m.status,ticking,end].join(':')};
 }
 if(validMinute(m.minute))return {minute:m.minute,second:null,extra:null,key:'f:'+m.minute+':'+m.status};
 return null;
}
// A repeated reading is not a fresh minute just because the HTTP request succeeded.
export function syncClockSnapshot(match,previous,now=Date.now()){
 if(!active(match)||paused(match)||match.status==='PENALTY_SHOOTOUT')return null;
 const r=reading(match);if(!r)return null;
 const observed=match.providerObservedAt;
 const at=r.ticking&&Number.isFinite(observed)&&observed<=now+5000?Math.min(now,observed):now;
 return previous?.key===r.key?previous:{...r,at};
}
export function liveMatchClock(match,now=Date.now(),snapshot=null){
 if(!active(match))return null;
 if(match.periodClock?.phase==='HT')return now<=match.periodClock.validUntil?{label:'HT',estimated:false,source:'DataSportsAPI'}:{label:'LIVE',estimated:false,unavailable:true};
 if(match.periodClock&&match.status==='IN_PLAY'){
  const c=match.periodClock;
  const elapsed=c.offset+Math.floor((now-c.start)/1000);
  if(now>=c.observedAt-5000&&now<=c.validUntil&&elapsed>=c.offset&&elapsed<=c.end+c.maxExtra){
   const label=elapsed>=c.end?String(c.end/60)+'+'+Math.floor((elapsed-c.end)/60)+':'+String((elapsed-c.end)%60).padStart(2,'0'):String(Math.floor(elapsed/60))+':'+String(elapsed%60).padStart(2,'0');
   return {label,estimated:false,source:'DataSportsAPI'};
  }
  return {label:'LIVE',estimated:false,unavailable:true};
 }
 if(paused(match))return {label:'HT',estimated:false};
 if(match.status==='PENALTY_SHOOTOUT')return {label:'PEN',estimated:false};
 const r=reading(match);
 if(!r)return {label:match.status==='EXTRA_TIME'?'ET':'LIVE',estimated:false,unavailable:true};
 // Avoid an old minute remaining on screen indefinitely. Status is still available.
 if(snapshot?.key===r.key&&now-snapshot.at>180000)return {label:match.status==='EXTRA_TIME'?'ET':'LIVE',estimated:false,unavailable:true};
 // Sportmonks explicitly flags an actively running period. Smooth its reported
 // reading between fresh samples, but stop if no new reading arrives.
 if(r.ticking&&snapshot?.key===r.key){
  const age=Math.max(0,now-snapshot.at);
  if(age>90000)return {label:match.status==='EXTRA_TIME'?'ET':'LIVE',estimated:false,unavailable:true};
  const seconds=r.minute*60+r.second+Math.floor(age/1000);
  if(seconds>180*60)return {label:'LIVE',estimated:false,unavailable:true};
  const minute=Math.floor(seconds/60),sec=String(seconds%60).padStart(2,'0');
  const label=r.end&&minute>=r.end?r.end+'+'+(minute-r.end)+':'+sec:minute+':'+sec;
  return {label,estimated:false,source:'Sportmonks'};
 }
 const minute=String(r.minute)+(r.extra?'+'+r.extra:'');
 return {label:r.second===null?minute+'′':minute+':'+String(r.second).padStart(2,'0'),estimated:false};
}
