// Evidence-based analyst observations used even when the AI provider is unavailable.
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={possession:['possession','ballpossession','ballpossessionpercentage'],shots:['shots','totalshots','shots total','shotstotal'],onTarget:['shotsontarget','shotsongoal','shotsonnet'],xg:['expectedgoals','xg','expectedgoalsxg'],corners:['corners','cornerkicks']};
function numeric(v){if(typeof v==='number')return Number.isFinite(v)&&v>=0?v:null;if(typeof v==='string'&&/^\s*\d+(?:\.\d+)?%?\s*$/.test(v))return Number.parseFloat(v);return null}
function pair(stats,keys){if(!stats?.home||!stats?.away)return null;const read=side=>{for(const [k,v] of Object.entries(stats[side]))if(keys.map(norm).includes(norm(k))){const n=numeric(v);if(n!==null)return n}return null};const h=read('home'),a=read('away');return h===null||a===null?null:[h,a]}
const rounded=n=>Math.round(n*10)/10;
export function validAnalysisFocus(focus){return ['story','tactics','form','moments'].includes(focus)?focus:'story'}
export function analyzeMatch(f,lang='en',focus='story'){
 const am=lang==='am',H=f.home||'Home team',A=f.away||'Away team',names=[H,A],out=[];
 const add=(category,title,en,local)=>out.push({category,title:am?title[1]:title[0],text:am?local:en});
 const hasPlayed=!['TIMED','SCHEDULED','POSTPONED','CANCELLED'].includes(f.status);
 const stat=Object.fromEntries(Object.entries(aliases).map(([key,keys])=>[key,hasPlayed?pair(f.statistics,keys):null]));
 if(stat.possession&&stat.possession.every(v=>v<=100)&&Math.abs(stat.possession[0]+stat.possession[1]-100)<=2){
  const p=stat.possession,leader=p[0]>=p[1]?0:1,other=1-leader,gap=rounded(Math.abs(p[0]-p[1]));
  const shots=stat.shots,shotLeader=shots&&shots[0]!==shots[1]?(shots[0]>shots[1]?0:1):null;
  const contrast=gap>=8&&shotLeader!==null&&shotLeader!==leader;
  add('tactics',['Control versus attacking threat','የኳስ ቁጥጥርና የማጥቃት ስጋት'],
   gap>=8?(names[leader]+' had more of the ball ('+p[leader]+'%–'+p[other]+'%). '+(contrast?names[other]+' still produced more shots ('+shots[other]+'–'+shots[leader]+'), so the possession advantage did not translate into greater shooting volume.':'Possession indicates ball control, but not necessarily territory, chance quality or superiority.')):'Possession was relatively balanced ('+p[0]+'%–'+p[1]+'%). Neither side had a large advantage in time on the ball.',
   gap>=8?names[leader]+' የኳስ ቁጥጥር ብልጫ ነበረው ('+p[leader]+'%–'+p[other]+'%)። '+(contrast?names[other]+' ግን ብዙ ሙከራዎችን አድርጓል ('+shots[other]+'–'+shots[leader]+')፤ የኳስ ቁጥጥሩ ወደ ብዙ ሙከራ አልተለወጠም።':'የኳስ ቁጥጥር ብቻ የጎል ዕድል ጥራትን ወይም የጨዋታ ብልጫን አያረጋግጥም።'):'የኳስ ቁጥጥሩ ተመጣጣኝ ነበር ('+p[0]+'%–'+p[1]+'%)።');
 }
 if(stat.shots){
  const s=stat.shots,on=stat.onTarget,leader=s[0]===s[1]?null:s[0]>s[1]?0:1;
  let en=leader===null?'Both sides recorded the same shooting volume ('+s[0]+' each).':names[leader]+' generated more attempts ('+s[leader]+'–'+s[1-leader]+'), indicating greater shooting activity, not automatically better chances.';
  let local=leader===null?'ሁለቱም ቡድኖች እኩል ሙከራ አድርገዋል ('+s[0]+')።':names[leader]+' ብዙ ሙከራዎችን አድርጓል ('+s[leader]+'–'+s[1-leader]+')። ይህ ብቻ የዕድሎቹን ጥራት አያረጋግጥም።';
  if(on&&s.every((n,i)=>n>0&&on[i]<=n)){const pct=s.map((n,i)=>Math.round(100*on[i]/n));en+=' On-target rate was '+pct[0]+'% for '+H+' versus '+pct[1]+'% for '+A+' ('+on[0]+'–'+on[1]+' on target). This measures accuracy, not shot difficulty.';local+=' ወደ ጎል ያመሩ ሙከራዎች '+H+' '+pct[0]+'%፣ '+A+' '+pct[1]+'% ነበሩ ('+on[0]+'–'+on[1]+')።';}
  add('tactics',['Chance creation and accuracy','የጎል ዕድል ፈጠራና ትክክለኛነት'],en,local);
 }else if(stat.onTarget){
  const p=stat.onTarget;add('tactics',['Shots on target','ወደ ጎል ያመሩ ሙከራዎች'],H+' recorded '+p[0]+' on-target attempts versus '+p[1]+' for '+A+'. Total shots and chance quality are not established.',H+' '+p[0]+'፣ '+A+' '+p[1]+' ወደ ጎል ያመሩ ሙከራዎችን አድርገዋል። የዕድሎቹ ጥራት አልተረጋገጠም።');
 }
 if(stat.corners){const c=stat.corners,leader=c[0]===c[1]?null:c[0]>c[1]?0:1;if(leader!==null)add('tactics',['Set-piece opportunities','የማዕዘን ምት ዕድሎች'],names[leader]+' won more corners ('+c[leader]+'–'+c[1-leader]+'), giving them more corner restarts. Corners alone do not show whether those restarts created clear chances or whether the team dominated territory.',names[leader]+' ብዙ የማዕዘን ምቶችን ('+c[leader]+'–'+c[1-leader]+') አግኝቷል። ይህ ብቻ የጎል ዕድል ጥራትን ወይም የሜዳ ብልጫን አያረጋግጥም።')}
 const score=f.score,half=f.halfTime,hasScore=Number.isFinite(score?.home)&&Number.isFinite(score?.away),final=f.status==='FINISHED';
 if(stat.xg){const x=stat.xg;const lead=x[0]===x[1]?null:x[0]>x[1]?0:1;let en='Reported expected goals (xG): '+H+' '+rounded(x[0])+', '+A+' '+rounded(x[1])+'. '+(lead===null?'The model rates the teams’ aggregate chances equally.':names[lead]+' had the higher aggregate chance-quality estimate.');let local='የጎል ዕድል (xG)፦ '+H+' '+rounded(x[0])+'፣ '+A+' '+rounded(x[1])+'። '+(lead===null?'የሁለቱ ቡድኖች ዕድል ተመጣጣኝ ነበር።':names[lead]+' ከፍተኛ ግምታዊ የጎል ዕድል ነበረው።');if(final&&hasScore&&lead!==null&&((lead===0&&score.home<score.away)||(lead===1&&score.away<score.home))){en+=' The losing team had the higher xG; the scoreline and chance-quality estimate tell different stories. This does not establish why goals were missed.';local+=' የተሸነፈው ቡድን ከፍተኛ xG ነበረው። ውጤቱና የዕድል ግምቱ የተለያዩ ስዕሎችን ያሳያሉ።';}add('tactics',['Chance quality versus result','የዕድል ጥራትና ውጤት'],en,local)}
 if(final&&hasScore&&score.home!==score.away&&stat.onTarget){
  const winner=score.home>score.away?0:1,loser=1-winner,shots=stat.onTarget;
  if(shots[loser]>shots[winner])add('tactics',['Shot pressure did not decide the result','የሙከራዎች ብዛትና ውጤት'],names[loser]+' lost despite recording more shots on target ('+shots[loser]+'–'+shots[winner]+'). '+names[winner]+' achieved the better scoreline with fewer on-target attempts; finishing and goalkeeping are possible factors, but chance quality and saves would be needed to assess why.',names[loser]+' ብዙ ወደ ጎል ያመሩ ሙከራዎችን ('+shots[loser]+'–'+shots[winner]+') ቢያደርግም ተሸንፏል። '+names[winner]+' በጥቂት ሙከራዎች የተሻለ ውጤት አግኝቷል፤ ምክንያቱን ለማወቅ የዕድል ጥራትና የግብ ጠባቂ መረጃ ያስፈልጋል።');
 }
 if(hasScore&&final&&Number.isFinite(half?.home)&&Number.isFinite(half?.away)&&score.home>=half.home&&score.away>=half.away){
  const h=score.home-half.home,a=score.away-half.away;const before=Math.sign(half.home-half.away),after=Math.sign(score.home-score.away);const swing=before!==after;
  add('moments',['How the score changed after halftime','ከዕረፍት በኋላ የውጤቱ ለውጥ'],
   'It was '+half.home+'–'+half.away+' at halftime and finished '+score.home+'–'+score.away+'. '+H+' scored '+h+' and '+A+' '+a+' after the interval. '+(swing?'The scoreline shifted materially after halftime; the exact tactical cause is not established.':'The result’s direction did not change after halftime.'),
   'በዕረፍት '+half.home+'–'+half.away+'፣ በመጨረሻ '+score.home+'–'+score.away+' ሆኗል። '+H+' '+h+'፣ '+A+' '+a+' ጎሎችን ከዕረፍት በኋላ አስቆጥረዋል። '+(swing?'የውጤቱ አቅጣጫ ተቀይሯል፤ የስልት ምክንያቱ አልተረጋገጠም።':'የውጤቱ አቅጣጫ አልተቀየረም።'));
 }
 // Do not infer goal order, a comeback, or match momentum from incomplete event feeds.
 const goalRows=(f.goals||[]).length?f.goals:(f.events||[]).filter(g=>['goal','owngoal','penaltygoal'].includes(norm(g.type))&&!/disallow|cancel|miss|var/i.test(g.detail||''));
 const goals=goalRows.filter(g=>Number.isFinite(g.minute)&&g.team&&g.player).sort((a,b)=>a.minute-b.minute);
 if(goals.length){const first=goals[0],last=goals.at(-1);add('moments',['Recorded scoring moments','የተመዘገቡ ጎሎች'], 'The available goal record starts with '+first.player+' ('+first.team+', '+first.minute+'′)'+(last!==first?' and ends with '+last.player+' ('+last.team+', '+last.minute+'′)':'')+'. These are recorded events, not proof that the timeline is complete.','የተገኘው የጎል መዝገብ '+first.player+' ('+first.team+'፣ '+first.minute+'′) ይጀምራል'+(last!==first?'፣ '+last.player+' ('+last.team+'፣ '+last.minute+'′) ይጨርሳል':'')+'። የክስተቶቹ መዝገብ ሙሉ መሆኑ አልተረጋገጠም።')}
 // Reconstruct score progression only if recorded goal counts match the final score.
 const teamKey=x=>norm(String(x).replace(/\s+(?:FC|CF|AFC|SC)$/i,''));
 const sides=goals.map(g=>teamKey(g.team)===teamKey(H)?0:teamKey(g.team)===teamKey(A)?1:-1);
 if(final&&hasScore&&goals.length>0&&sides.every(i=>i>=0)&&sides.filter(i=>i===0).length===score.home&&sides.filter(i=>i===1).length===score.away){
  const running=[0,0];const sequence=goals.map((g,i)=>{running[sides[i]]++;return g.minute+'′ '+g.player+' ('+running[0]+'–'+running[1]+')'});
  add('moments',['Complete recorded score progression','የተመዘገበው የውጤት ሂደት'],sequence.join(' → ')+'. The scoring record reconciles with the reported final result. Goal timing shows changes in game state, not the cause of those changes.',sequence.join(' → ')+'። የጎል መዝገቡ ከመጨረሻው ውጤት ጋር ይስማማል፤ የለውጡን ምክንያት አያረጋግጥም።');
 }
 for(const t of f.recentForm||[]){
  let n=0,w=0,d=0,gf=0,ga=0,clean=0,noGoal=0;
  for(const r of t.results||[]){const home=norm(r.home)===norm(t.team),away=norm(r.away)===norm(t.team);if(!home&&!away)continue;const a=home?r.score?.home:r.score?.away,b=home?r.score?.away:r.score?.home;if(!Number.isFinite(a)||!Number.isFinite(b))continue;n++;gf+=a;ga+=b;if(a>b)w++;if(a===b)d++;if(b===0)clean++;if(a===0)noGoal++}
  if(!n)continue;
  add('form',['Pre-match form: '+t.team,'ከጨዋታ በፊት፦ '+t.team],t.team+' averaged '+rounded(gf/n)+' goals scored and '+rounded(ga/n)+' conceded over '+n+' recorded prior matches, with '+clean+' clean sheets and '+noGoal+' matches without scoring. '+(w===n?'They won every match in the sample.':w===0?'They did not win in this sample.':'Their results were mixed ('+w+' wins, '+d+' draws, '+(n-w-d)+' losses).')+' This is historical form, not evidence of how they played in this fixture.',t.team+' በ'+n+' ቀደምት ጨዋታዎች በአማካይ '+rounded(gf/n)+' ጎል አስቆጥሮ '+rounded(ga/n)+' ጎል ተቆጥሮበታል። '+clean+' ጨዋታ ጎል ሳይገባበት፣ '+noGoal+' ጨዋታ ጎል ሳያስቆጥር አጠናቋል። ይህ ቀደምት ታሪክ እንጂ የዚህ ጨዋታ አፈጻጸም ማስረጃ አይደለም።');
 }
 const chosen=validAnalysisFocus(focus);
 const sorted=chosen==='story'?out:[...out.filter(x=>x.category===chosen),...out.filter(x=>x.category!==chosen)];
 if(!hasPlayed)add('limitations',['Before kickoff','ከጨዋታ በፊት'],'No match performance has been recorded yet. The analysis can discuss prior form and matchup context only.','የጨዋታው አፈጻጸም ገና አልተመዘገበም። የቅርብ ጊዜ ውጤቶችና የቡድኖቹ ግንኙነት ብቻ ሊታዩ ይችላሉ።');
 else if(!out.some(x=>x.category==='tactics'))add('limitations',['What the data cannot establish','መረጃው የማያረጋግጠው'], 'Possession, shots and chance-quality evidence are missing or incomplete. The score alone cannot establish who controlled play, pressed effectively, or deserved to win.','የኳስ ቁጥጥር፣ የሙከራ እና የዕድል ጥራት መረጃ ጎድሏል። ውጤቱ ብቻ ማን ተቆጣጥሮ እንደነበር ወይም ማን ማሸነፍ እንደነበረበት አያረጋግጥም።');
 if(chosen==='story')return out;
 return [...sorted,...out.filter(x=>x.category==='limitations')];
}
