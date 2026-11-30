// Dated, explicitly sourced corrections to stale club metadata.
// Never present a provider fetch timestamp as independent verification.
const unitedCoach={
  name:'Mauricio Pochettino',
  effectiveFrom:'2026-11-18',
  verifiedOn:'2026-11-30',
  source:'Manchester United official announcement',
  sourceUrl:'https://www.manutd.com/en/news/mauricio-pochettino-agrees-to-become-united-head-coach',
  superseded:['Michael Carrick']
};
export function applyClubFacts(team,now=new Date()){
  const result={...team,coachVerification:{status:'provider-reported',source:'Football data provider'}};
  // Only apply an authoritative correction to the identified men's first team.
  const isUnited=String(team.id)==='66'&&(team.name==='Manchester United FC'||team.name==='Manchester United');
  if(!isUnited||now.toISOString().slice(0,10)<unitedCoach.effectiveFrom)return result;
  const current=team.coach?.name?.trim();
  if(!current||current===unitedCoach.name||unitedCoach.superseded.includes(current)){
    return {...result,coach:{name:unitedCoach.name},coachVerification:{status:'official-announcement',source:unitedCoach.source,sourceUrl:unitedCoach.sourceUrl,effectiveFrom:unitedCoach.effectiveFrom,verifiedOn:unitedCoach.verifiedOn}};
  }
  // A different later provider record may be a subsequent appointment. Flag it for verification.
  return {...result,coachVerification:{status:'conflicting',source:'Football data provider',lastVerified:unitedCoach.name,verifiedOn:unitedCoach.verifiedOn,sourceUrl:unitedCoach.sourceUrl}};
}
