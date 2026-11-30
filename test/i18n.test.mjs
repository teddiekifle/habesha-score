import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {translate,localizedError} from '../public/i18n.js';
import {createIntegrations} from '../integrations.mjs';
import {createServer} from '../server.mjs';
test('every static UI translation marker and accessible attribute has an Amharic value',async()=>{
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 for(const [,key] of html.matchAll(/data-i(?:-aria-label|-title|-placeholder)?="([^"]+)"/g)){
  assert.notEqual(translate('am',key),key,key);assert.equal(translate('en',key),key);
 }
 assert.doesNotMatch(html,/github\.com|Project source/);assert.match(html,/© 2026 teddiekifle/);
});
test('dynamic interface, filters, tables, profiles, stats and errors are localized',()=>{
 for(const key of ['Finished','Awaiting','Match centre','Lineups','Match statistics','Possession','Standings','Head coach','Squad','Nationality','Player profile','Feed unavailable','No completed results available','3 matches','Browse 12 competitions','Last 5 completed matches · newest first','Checked 12:30 EAT','~HT 12:34','Official appointment effective 2026-11-18 · source checked 2026-11-30']){
  assert.match(translate('am',key),/[\u1200-\u137f]/u,key);
  assert.equal(translate('en',key),key);
 }
 assert.equal(translate('am','Arsenal FC'),'Arsenal FC');assert.equal(translate('am','90+2:15'),'90+2:15');assert.equal(translate('am',2),2);
 assert.match(localizedError('am','Provider failed (403).'),/403/);
});
test('Amharic deterministic AI fallback keeps facts and localizes the standings',async()=>{
 const i=createIntegrations({routerKey:'',fetcher:async()=>{throw Error('Unexpected network')}});
 const result=await i.preview({id:1,home:{name:'Club A'},away:{name:'Club B'},status:'FINISHED',score:{home:2,away:1}},'am',{standings:[{team:'Club A',position:1,points:29,played:12}]});
 assert.equal(result.fallback,true);assert.match(result.text,/Club A/);assert.match(result.text,/2–1/);assert.match(result.text,/29 ነጥብ/);assert.doesNotMatch(result.text,/Match overview|Latest league standings/);
});
test('translation module is served and included in offline shell',async()=>{
 const s=createServer({token:''});await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+s.address().port;assert.equal((await fetch(base+'/i18n.js')).status,200);assert.match(await(await fetch(base+'/sw.js')).text(),/i18n\.js/)}finally{await new Promise(r=>s.close(r))}
});
