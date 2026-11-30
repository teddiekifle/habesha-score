// Match-scoped provider ratings, never computed from scores or guessed.
export function validRating(value){
 if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim())))return null;
 const rating=Number(value);return Number.isFinite(rating)&&rating>0&&rating<=10?rating:null;
}
export function rankRatings(rows){
 const unique=new Map();
 for(const r of Array.isArray(rows)?rows:[]){const rating=validRating(r.rating);if(rating===null||!r.name||!['home','away'].includes(r.side))continue;const key=r.side+'|'+(r.providerPlayerId??r.name);if(!unique.has(key))unique.set(key,{...r,rating})}
 return [...unique.values()].sort((a,b)=>b.rating-a.rating||a.name.localeCompare(b.name));
}
const normalize=name=>String(name??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function ratingFor(player,side,rows,source,ratingsSource){
 const candidates=rows.filter(r=>r.side===side);
 if(source&&source===ratingsSource&&player.providerPlayerId!=null){const found=candidates.filter(r=>r.providerPlayerId!=null&&String(r.providerPlayerId)===String(player.providerPlayerId));return found.length===1?validRating(found[0].rating):null}
 // Names can only be used when a single exact normalized name matches on the same team.
 const key=normalize(player.name),found=candidates.filter(r=>key&&normalize(r.name)===key);
 return found.length===1?validRating(found[0].rating):null;
}
