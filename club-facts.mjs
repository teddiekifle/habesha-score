// Official appointment evidence is separate from the provider's current report.
// A dated announcement is not a guarantee that a coach is still in office.
const leagueSource='https://www.premierleague.com/en/news/4325264/list-of-202627-premier-league-club-managers';
const baselineDate='2026-08-05'; // Latest appointment date in the retrieved season list.
const baseline=[
  [57,'Arsenal','Mikel Arteta'],
  [58,'Aston Villa','Unai Emery'],
  [1044,'Bournemouth','Marco Rose',['AFC Bournemouth']],
  [402,'Brentford','Keith Andrews'],
  [397,'Brighton & Hove Albion','Fabian Hürzeler',['Brighton Hove','Brighton and Hove Albion','Brighton']],
  [61,'Chelsea','Xabi Alonso'],
  [1076,'Coventry City','Frank Lampard',['Coventry']],
  [354,'Crystal Palace','Pierre Sage'],
  [62,'Everton','David Moyes'],
  [63,'Fulham','Álvaro Arbeloa'],
  [322,'Hull City','Sergej Jakirović',['Hull']],
  [349,'Ipswich Town',"Gary O'Neil",['Ipswich']],
  [341,'Leeds United','Daniel Farke',['Leeds']],
  [64,'Liverpool','Andoni Iraola'],
  [65,'Manchester City','Enzo Maresca',['Man City']],
  [66,'Manchester United','Michael Carrick',['Man United','Man Utd']],
  [67,'Newcastle United','Matthias Jaissle',['Newcastle']],
  [351,'Nottingham Forest','Oliver Glasner',['Nott’m Forest','Nottingham']],
  [71,'Sunderland','Régis Le Bris'],
  [73,'Tottenham Hotspur','Roberto De Zerbi',['Tottenham','Spurs']]
].map(([id,club,name,aliases=[]])=>({id,club,name,aliases}));
const announcements=new Map([
  [66,{name:'Mauricio Pochettino',effectiveFrom:'2026-11-18',verifiedOn:'2026-11-30',source:'Manchester United official announcement',sourceUrl:'https://www.manutd.com/en/news/mauricio-pochettino-agrees-to-become-united-head-coach',superseded:['Michael Carrick']}],
  [354,{name:'Thomas Frank',effectiveFrom:'2026-11-16',verifiedOn:'2026-11-30',source:'Premier League official announcement',sourceUrl:'https://www.premierleague.com/en/news/4764060/thomas-frank-appointed-crystal-palace-manager',superseded:['Pierre Sage']}]
]);
const normalized=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const clubKey=value=>normalized(String(value??'').replace(/\s+(?:A?FC|CF)$/i,''));
const equalNames=(a,b)=>normalized(a)===normalized(b);
export function applyClubFacts(team,now=new Date()){
  const today=now.toISOString().slice(0,10);
  const current=team.coach?.name?.trim();
  const end=team.coach?.contract?.until;
  const expired=typeof end==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&end<today;
  const result={...team,coachVerification:{status:!current?'unavailable':expired?'expired-contract':'provider-reported',source:'Football data provider'}};
  if(['hl-2501873','ds-112244'].includes(String(team.id))&&clubKey(team.name)==='alnassr'){
    const sourceUrl='https://www1.spl.com.sa/en/teams/al-nassr',verifiedOn='2026-12-04';
    const facts={...result,founded:team.founded||'1955',venue:team.venue||'Al Awwal Park',clubColors:'Yellow / Blue',
      clubFactsSources:[{label:'Saudi Pro League',url:sourceUrl},{label:'Saudipedia',url:'https://saudipedia.com/en/al-nassr-club'}]};
    if((!current||expired)&&today>=verifiedOn){
      facts.coach={name:'Ange Postecoglou'};
      facts.coachVerification={status:'last-verified',source:'Saudi Pro League',sourceUrl,verifiedOn};
    }
    return facts;
  }
  const entry=baseline.find(x=>String(x.id)===String(team.id)&&[x.club,...x.aliases].some(n=>clubKey(n)===clubKey(team.name)));
  if(!entry)return result;
  const appointment=announcements.get(entry.id);
  if(appointment&&today>=appointment.effectiveFrom){
    const {superseded,...evidence}=appointment;
    if(!current||equalNames(current,appointment.name)||superseded.some(n=>equalNames(n,current))){
      return {...result,coach:{name:appointment.name},coachVerification:{status:'official-announcement',...evidence}};
    }
    return {...result,coachVerification:{status:'conflicting',...evidence,lastVerified:appointment.name}};
  }
  if(today<baselineDate)return result;
  const evidence={source:'Premier League season manager list',sourceUrl:leagueSource,baselineDate,lastVerified:entry.name};
  if(!current||expired)return {...result,coachVerification:{status:'baseline-only',...evidence}};
  return {...result,coachVerification:{status:equalNames(current,entry.name)?'baseline-agreement':'baseline-conflict',...evidence}};
}
