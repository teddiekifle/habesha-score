// Give provider-supplied RGB values a readable color name without inventing missing colors.
const named={Black:'#000000',White:'#ffffff',Gray:'#808080',Grey:'#808080',Red:'#e31b23',Orange:'#ff8000',Yellow:'#ffff00',Gold:'#d4af37',Green:'#008000',Turquoise:'#40e0d0',Cyan:'#00ffff',Blue:'#0080ff',Navy:'#000080',Purple:'#800080',Pink:'#ffc0cb',Brown:'#964b00',Maroon:'#800000',Silver:'#c0c0c0'};
export function clubColorParts(value){
 if(typeof value!=='string')return [];
 return value.split(/\s*[/,;]\s*/).map(v=>v.trim()).filter(Boolean).map(v=>{
  const namedColor=Object.keys(named).find(k=>k.toLowerCase()===v.toLowerCase());
  if(namedColor)return {label:namedColor,hex:named[namedColor]};
  if(!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v))return {label:v,hex:null};
  const hex=v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v.toLowerCase();
  const [r,g,b]=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255);
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,s=max?d/max:0;
  let label;
  if(max<0.12)label='Black';
  else if(s<0.12)label=min>0.88?'White':'Gray';
  else {
   const hue=((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360;
   if(hue<15||hue>=345)label=max<0.55?'Maroon':'Red';
   else if(hue<45)label=max<0.6?'Brown':'Orange';
   else if(hue<70)label='Yellow';
   else if(hue<165)label='Green';
   else if(hue<195)label='Turquoise';
   else if(hue<255)label=max<0.55?'Navy':'Blue';
   else if(hue<290)label='Purple';
   else label=max>0.65?'Pink':'Purple';
  }
  return {label,hex};
 });
}
