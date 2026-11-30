// Preserve provider-scoped identities: a player's ID must not cross data providers.
export function validPlayerQuery(value){
 if(typeof value!=='string')return null;
 const query=value.trim().replace(/\s+/g,' ');
 return (query.match(/\p{L}/gu)||[]).length>=2&&query.length<=60&&/^[\p{L}\p{M}'’ .-]+$/u.test(query)?query:null;
}
export function sportmonksPlayer(p){
 if(!Number.isSafeInteger(Number(p?.id))||Number(p.id)<=0)return null;
 const name=p.display_name||p.common_name||p.name||[p.firstname,p.lastname].filter(Boolean).join(' ');
 if(typeof name!=='string'||!name.trim())return null;
 return {id:'sm-'+p.id,name,crest:p.image_path||null,nationality:p.nationality?.name||null,position:p.position?.name||null,dateOfBirth:p.date_of_birth||null,source:'Sportmonks'};
}
export function ratingPlayerReference(row,source){
 if(source!=='Sportmonks'||!Number.isSafeInteger(Number(row?.providerPlayerId))||Number(row.providerPlayerId)<=0||!row.name)return null;
 return {id:'sm-'+row.providerPlayerId,name:row.name,crest:row.photo||null,source};
}
