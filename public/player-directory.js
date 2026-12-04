// Preserve provider-scoped identities: a player's ID must not cross data providers.
export function validPlayerQuery(value){
 if(typeof value!=='string')return null;
 const query=value.trim().replace(/\s+/g,' ');
 return (query.match(/\p{L}/gu)||[]).length>=2&&query.length<=60&&/^[\p{L}\p{M}'’ .-]+$/u.test(query)?query:null;
}
export function playerHeightCm(value){
 if(typeof value!=='number'&&typeof value!=='string')return null;
 const match=String(value).trim().match(/^(\d{1,3}(?:[.,]\d{1,2})?)\s*(cm|m)?$/i);
 if(!match)return null;
 const number=Number(match[1].replace(',','.'));
 const cm=Math.round(number*(match[2]?.toLowerCase()==='m'?100:1));
 return cm>=100&&cm<=250?cm:null;
}

export function sportmonksPlayer(p){
 if(!Number.isSafeInteger(Number(p?.id))||Number(p.id)<=0)return null;
 const name=p.display_name||p.common_name||p.name||[p.firstname,p.lastname].filter(Boolean).join(' ');
 if(typeof name!=='string'||!name.trim())return null;
 return {id:'sm-'+p.id,name,nameAliases:[p.name,p.fullname,p.display_name,typeof p.display_name==='string'&&!p.display_name.includes(' ')&&p.lastname?p.display_name+' '+p.lastname:null,p.common_name].filter(Boolean),crest:p.image_path||null,nationality:p.nationality?.name||null,position:p.position?.name||null,dateOfBirth:p.date_of_birth||null,heightCm:playerHeightCm(p.height),source:'Sportmonks'};
}
const playerPrefixes = Object.freeze({Sportmonks:'sm-',Highlightly:'hl-',DataSportsAPI:'ds-','API-Football':'af-'});
export function lineupPlayerReference(row, source){
 if(!row?.name)return null;
 const providerId = row.providerPlayerId ?? row.id;
 if(/^(?:sm|hl|ds|af)-[1-9]\d*$/.test(String(row.id)))return {...row,crest:row.crest||row.photo||null};
 if(!Number.isSafeInteger(Number(providerId))||Number(providerId)<=0)return null;
 const prefix = Object.hasOwn(playerPrefixes,source)?playerPrefixes[source]:null;
 if(prefix===null&&(!row.id||row.providerPlayerId!=null))return null;
 return {...row,id:(prefix||'')+providerId,crest:row.crest||row.photo||null,source};
}

export function ratingPlayerReference(row,source){
 if(!['Sportmonks','Highlightly','DataSportsAPI'].includes(source)||!Number.isSafeInteger(Number(row?.providerPlayerId))||Number(row.providerPlayerId)<=0||!row.name)return null;
 return {id:playerPrefixes[source]+row.providerPlayerId,name:row.name,crest:row.photo||null,source};
}

export const personName=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const photoUrl=value=>typeof value==='string'&&/^https:\/\//i.test(value)?value:null;
// Exact name (including provider aliases) AND date of birth; never guess from a similar name.
export function matchSportmonksPlayer(primary,rawPlayers){
 const dob=primary?.dateOfBirth,full=personName(primary?.name);
 if(!full||!/^\d{4}-\d{2}-\d{2}$/.test(dob||''))return null;
 const candidates=(Array.isArray(rawPlayers)?rawPlayers:[]).filter(p=>{
  if(p?.date_of_birth!==dob||!Number.isSafeInteger(Number(p.id))||Number(p.id)<=0)return false;
  return [p.name,p.display_name,p.common_name,p.fullname,[p.firstname,p.lastname].filter(Boolean).join(' ')].some(n=>personName(n)===full);
 });
 const unique=new Map(candidates.map(p=>[String(p.id),p]));if(unique.size!==1)return null;
 return [...unique.values()][0];
}
export function matchPlayerPortrait(primary,rawPlayers){
 const player=matchSportmonksPlayer(primary,rawPlayers);
 return photoUrl(player?.image_path)?{crest:player.image_path,portraitSource:'Sportmonks'}:null;
}
