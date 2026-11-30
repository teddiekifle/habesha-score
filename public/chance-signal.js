// Provider counter deltas are recently reported events, never predictions.
// Missing data is distinct from a confirmed zero.
const active=m=>['IN_PLAY','LIVE','EXTRA_TIME'].includes(m?.status)&&m?.category!=='pending';
const keys=['bigChance','dangerousAttack'],sides=['home','away'];
export const CHANCE_TTL=20000;
export const CHANCE_POLL=30000;
const number=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:null;
const normalized=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\b(?:fc|cf|afc|sc|ac)\b/g,'').replace(/[^a-z0-9]/g,'');
const identity=m=>[m?.id,m?.utcDate,normalized(m?.home?.name),normalized(m?.away?.name)].join('|');
const scoreKey=m=>number(m.score?.home)!==null&&number(m.score?.away)!==null?m.score.home+':'+m.score.away:null;
export function chanceCounters(fixture){
 const out={home:{bigChance:null,dangerousAttack:null},away:{bigChance:null,dangerousAttack:null}};
 for(const side of sides){const participant=fixture.participants?.find(p=>p.meta?.location===side);if(!participant)continue;
  for(const row of fixture.statistics||[]){if(String(row.participant_id)!==String(participant.id))continue;const type=row.type||{},name=normalized(type.developer_name||type.code||type.name);
   const key=['bigchancescreated','bigchancecreated','bigchances'].includes(name)?'bigChance':(name==='dangerousattacks'||Number(row.type_id)===44)?'dangerousAttack':null;
   if(!key)continue;const value=number(row.data?.value);if(value!==null)out[side][key]=value;
  }
 }
 return out;
}
export function observeChance(previous,match,now=Date.now()){
 const valid=active(match),score=scoreKey(match),counts=match.counts||{};
 const state={identity:identity(match),status:match.status,active:valid,score,counts,at:now,signals:[]};
 // Do not replay pre-existing totals, cross a break, or flash after a goal/score correction.
 if(!valid||!previous?.active||previous.identity!==state.identity||previous.status!==match.status||
   score===null||previous.score!==score||now-previous.at>90000||now<=previous.at)return state;
 for(const side of sides){
  const change=key=>{const a=number(previous.counts?.[side]?.[key]),b=number(counts[side]?.[key]);return a===null||b===null?null:b-a};
  const deltas=keys.map(change);if(deltas.some(x=>x!==null&&x<0))continue;
  const type=deltas[0]>0?'bigChance':deltas[1]>0?'dangerousAttack':null;
  const last=previous.signals?.find(s=>s.side===side&&s.expiresAt>now);
  if(type)state.signals.push({side,type,observedAt:now,expiresAt:now+CHANCE_TTL});
  else if(last)state.signals.push(last);
 }
 return state;
}
export function matchChanceSignal(match,rows,side,now=Date.now()){
 if(!active(match))return null;
 const direct=rows.filter(r=>String(r.id)===String(match.id));
 const matches=direct.length?direct:rows.filter(r=>{
  const gap=Math.abs(Date.parse(r.utcDate)-Date.parse(match.utcDate));
  return Number.isFinite(gap)&&gap<=2*3600000&&normalized(r.home?.name)&&normalized(r.home?.name)===normalized(match.home?.name)&&normalized(r.away?.name)&&normalized(r.away?.name)===normalized(match.away?.name)
 });
 if(matches.length!==1)return null;
 const row=matches[0];if(!active(row)||scoreKey(match)!==scoreKey(row))return null;
 const signal=row.signals?.find(s=>s.side===side&&s.expiresAt>now&&s.observedAt<=now+5000&&['bigChance','dangerousAttack'].includes(s.type));
 return signal||null;
}
