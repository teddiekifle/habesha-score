import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeMatch,validAnalysisFocus} from '../match-insights.mjs';
import {createIntegrations} from '../integrations.mjs';
const facts={home:'Club A',away:'Club B',status:'FINISHED',score:{home:1,away:2},halfTime:{home:1,away:0},statistics:{home:{'Ball Possession':'64%','Total Shots':14,'Shots on Goal':7,'expected_goals':2.1},away:{'Ball Possession':'36%','Total Shots':8,'Shots on Goal':3,'expected_goals':0.8}},goals:[{minute:10,team:'Club A',player:'A Player'},{minute:80,team:'Club B',player:'B Player'}],recentForm:[{team:'Club A',results:[{home:'Club A',away:'Other',score:{home:2,away:0}},{home:'Other',away:'Club A',score:{home:1,away:1}}]}]};
test('analyst compares measured performance with scoreline and halftime changes',()=>{
 const r=analyzeMatch(facts);
 const text=r.map(x=>x.text).join(' ');
 assert.match(text,/64%–36%/);assert.match(text,/50% for Club A versus 38% for Club B/);assert.match(text,/losing team had the higher xG/);assert.match(text,/lost despite recording more shots on target/);assert.match(text,/scoreline shifted materially after halftime/);assert.match(text,/1.5 goals scored/);assert.match(text,/timeline is complete/);
});
test('missing, invalid, asymmetric and upcoming data cannot produce false tactical findings',()=>{
 const r=analyzeMatch({home:'A',away:'B',status:'FINISHED',score:{home:2,away:0},statistics:{home:{Shots:5,Possession:'70%'},away:{Possession:90}}});
 assert.equal(r.some(x=>x.category==='tactics'),false);assert.match(r.at(-1).text,/score alone cannot establish/);
 assert.equal(analyzeMatch({...facts,status:'TIMED'}).some(x=>x.category==='tactics'),false);assert.match(analyzeMatch({...facts,status:'TIMED'}).at(-1).text,/No match performance/);
});
test('possession contrast and zero shots are accurately distinguished',()=>{
 const r=analyzeMatch({...facts,statistics:{home:{Possession:65,Shots:0},away:{Possession:35,Shots:10}}});
 assert.match(r[0].text,/possession advantage did not translate/);assert.match(r[1].text,/10–0/);assert.doesNotMatch(r[1].text,/NaN|Infinity/);
});
test('focus ordering, Amharic localization, and unknown focus fallback',()=>{
 assert.equal(validAnalysisFocus('not-valid'),'story');assert.equal(analyzeMatch(facts,'en','moments')[0].category,'moments');assert.equal(analyzeMatch(facts,'en','form')[0].category,'form');assert.match(analyzeMatch(facts,'am')[0].text,/[\u1200-\u137f]/u);
});
test('different focuses and explicit regeneration make separate bounded AI requests, with evidence',async()=>{
 let calls=0;const prompts=[];
 const i=createIntegrations({routerKey:'test',fetcher:async(url,opts)=>{calls++;const input=JSON.parse(opts.body);prompts.push(input.messages[0].content);const payload=JSON.parse(input.messages[1].content);assert.ok(payload.analystObservations.length);return Response.json({choices:[{message:{content:'Evidence-led account of the game.'}}]})}});
 const m={id:100,home:{name:facts.home},away:{name:facts.away},status:facts.status,score:facts.score,halfTime:facts.halfTime};
 const context={statistics:facts.statistics,recentForm:facts.recentForm};
 const a=await i.preview(m,'en',context,{focus:'story'});assert.equal(a.focus,'story');assert.ok(a.insights.length);await i.preview(m,'en',context,{focus:'story'});assert.equal(calls,1);
 await i.preview(m,'en',context,{focus:'tactics'});assert.equal(calls,2);assert.notEqual(prompts[0],prompts[1]);
 await i.preview(m,'en',context,{focus:'story',refresh:true});assert.equal(calls,3);
 await i.preview(m,'en',{...context,statistics:{home:{Shots:11},away:{Shots:9}}},{focus:'story'});assert.equal(calls,4);
});
test('AI outage still returns meaningful analyst observations',async()=>{
 const i=createIntegrations({routerKey:'test',fetcher:async()=>new Response('',{status:429})});
 const r=await i.preview({id:888,home:{name:facts.home},away:{name:facts.away},score:facts.score,status:facts.status,halfTime:facts.halfTime},'en',{statistics:facts.statistics},{focus:'tactics'});
 assert.equal(r.fallback,true);assert.ok(r.insights.some(x=>x.text.includes('higher xG')));
});

test('complete goal sequence is only reconstructed when all goal counts match final score',()=>{
 const sample={...facts,goals:[{minute:10,team:'Club A',player:'A Player'},{minute:50,team:'Club B',player:'B Player'},{minute:80,team:'Club B',player:'C Player'}]};
 const insight=analyzeMatch(sample).find(x=>x.title==='Complete recorded score progression');assert.match(insight.text,/10′ A Player \(1–0\).*50′ B Player \(1–1\).*80′ C Player \(1–2\)/);
 assert.equal(analyzeMatch(facts).some(x=>x.title==='Complete recorded score progression'),false);
});
test('unsupported territorial claims trigger evidence-based fallback',async()=>{
 const i=createIntegrations({routerKey:'test',fetcher:async()=>Response.json({choices:[{message:{content:'Club A dictated the tempo and occupied the final third.'}}]})});
 const r=await i.preview({id:99,home:{name:facts.home},away:{name:facts.away},status:'FINISHED',score:facts.score},'en',{statistics:facts.statistics});
 assert.equal(r.fallback,true);assert.ok(r.insights.length);
});
