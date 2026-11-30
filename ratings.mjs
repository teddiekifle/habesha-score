import {rankRatings,validRating} from './public/player-ratings.js';
export function sportmonksRatings(f){
 const rows=[];
 for(const p of f?.lineups||[]){const t=f.participants?.find(x=>String(x.id)===String(p.team_id));const side=t?.meta?.location;if(!['home','away'].includes(side))continue;
 const detail=p.details?.find(d=>Number(d.type_id)===118||String(d.type?.code).toLowerCase()==='rating');
 const rating=validRating(detail?.data?.value);if(rating===null)continue;
 const minutes=p.details?.find(d=>d.type?.code==='minutes-played')?.data?.value;
 rows.push({side,team:t.name,name:p.player_name||p.player?.display_name||p.player?.name,providerPlayerId:p.player_id,shirtNumber:p.jersey_number,photo:p.player?.image_path,minutes:Number.isFinite(minutes)?minutes:null,rating});
 }
 return rankRatings(rows);
}
export function apiFootballRatings(f){
 const rows=[];
 for(const group of f?.players||[]){if(group.team?.id==null||f.teams?.home?.id==null||f.teams?.away?.id==null)continue;const side=String(group.team?.id)===String(f.teams?.home?.id)?'home':String(group.team?.id)===String(f.teams?.away?.id)?'away':null;if(!side)continue;
 for(const p of group.players||[]){const games=p.statistics?.[0]?.games,rating=validRating(games?.rating);if(rating===null)continue;rows.push({side,team:group.team.name,name:p.player?.name,providerPlayerId:p.player?.id,photo:p.player?.photo,minutes:games?.minutes??null,shirtNumber:games?.number,rating})}
 }
 return rankRatings(rows);
}

// Do not infer a past half rating from a later full-time rating.
export function ratingPhase(state){
 const x=String(state||'').toUpperCase();
 if(['HT','HALF_TIME','HALFTIME'].includes(x))return 'halftime';
 if(['FT','FULL_TIME','AET','FT_PEN','PEN','FINISHED'].includes(x))return 'fulltime';
 if(['1H','INPLAY_1ST_HALF','FIRST_HALF'].includes(x))return 'first-half';
 if(['2H','INPLAY_2ND_HALF','SECOND_HALF','ET','INPLAY_ET','INPLAY','LIVE','INPLAY_PENALTIES'].includes(x))return 'live';
 return 'unknown';
}
export function retainRatingSnapshot(previous,ratings,phase,now=new Date().toISOString()){
 const snapshot={ratings:rankRatings(ratings),capturedAt:now};
 const saved={firstHalf:previous?.firstHalf||null,fullTime:previous?.fullTime||null};
 if(snapshot.ratings.length&&phase==='halftime')saved.firstHalf=snapshot;
 if(snapshot.ratings.length&&phase==='fulltime')saved.fullTime=snapshot;
 return {...saved,phase,ratings:snapshot.ratings,observedAt:now};
}
