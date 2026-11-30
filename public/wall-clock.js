// Wall-clock times only: never use for elapsed match minutes or date grouping.
export const EAT='Africa/Addis_Ababa';
const formatters=new Map();
export function formatWallClock(value,lang='en'){
 const key=lang==='am'?'am':'en';
 if(!formatters.has(key))formatters.set(key,new Intl.DateTimeFormat(key==='am'?'am-ET-u-ca-gregory':'en-GB',{timeZone:EAT,hour:'numeric',minute:'2-digit',hourCycle:'h12',numberingSystem:'latn'}));
 const date=new Date(value);
 if(value==null||!Number.isFinite(date.getTime()))return '–';
 return formatters.get(key).formatToParts(date).map(part=>key==='en'&&part.type==='dayPeriod'?part.value.toUpperCase():part.value).join('').replace(/\s+/g,' ');
}
