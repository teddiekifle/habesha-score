import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createDataSportsLeagues,dsLeague,dsMatch} from '../datasports-leagues.mjs';
const home={id:11,name:'Ethiopian Coffee'},away={id:12,name:'Saint George'},league={id:42,name:'Premier League',sport:'football',country:{name:'Ethiopia',code:'ET'}};
const fixture={id:13,sport:'football',startTime:'2026-11-30T13:00:00Z',status:{type:'finished'},home,away,league,homeScore:{current:2},awayScore:{current:1}};
test('DataSports league names distinguish Ethiopian Premier League and normalize real match identity',()=>{
 assert.equal(dsLeague(league).name,'Ethiopian Premier League');assert.equal(dsMatch(fixture).id,'ds-13');assert.deepEqual(dsMatch(fixture).score,{home:2,away:1});assert.equal(dsMatch(fixture).status,'FINISHED');
 assert.equal(dsMatch({...fixture,sport:'basketball'}),null);
});
test('priority country directory, standings and fixtures are actual provider records',async()=>{
 const calls=[];const ds=createDataSportsLeagues({err:message=>Error(message),request:async path=>{
  calls.push(path);
  if(path.startsWith('leagues?'))return {data:path.includes('country=ET')?[league]:path.includes('country=SA')?[{id:43,name:'Professional League',sport:'football',country:{name:'Saudi Arabia'}}]:[{id:44,name:'MLS',sport:'football',country:{name:'USA'}}]};
  if(path.endsWith('/seasons'))return {data:[{id:99}]};
  if(path.includes('/standings?'))return {data:[{name:'League',rows:[{position:1,team:home,points:29,played:12,wins:9,draws:2,losses:1,scoreDifference:12}]}]};
  if(path.includes('/fixtures?'))return {data:[fixture]};
  return null;
 }});
 const d=await ds.competitionDirectory();assert.equal(d.competitions.length,3);assert.equal(d.competitions[1].name,'Saudi Pro League');assert.equal(d.competitions[2].area.name,'United States');assert.equal(d.partial,false);
 const t=await ds.competition('ds-42','standings');assert.equal(t.standings[0].table[0].team.id,'ds-11');assert.equal(t.standings[0].table[0].points,29);
 const f=await ds.competition('ds-42','matches');assert.equal(f.matches.length,1);assert.equal(f.matches[0].score.home,2);
});
test('dedicated search handles country and common league abbreviations without inventing results',async()=>{
 const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const start=source.indexOf('function leagueSearchMatches('),end=source.indexOf('\nfunction renderDirectory()',start);assert.ok(start>=0&&end>start);
 const match=vm.runInNewContext(source.slice(start,end)+'\nleagueSearchMatches',{translateText:x=>x});
 assert.equal(match(dsLeague(league),'ethio league'),true);assert.equal(match({name:'Saudi Professional League',area:{name:'Saudi Arabia'}},'SPL'),true);assert.equal(match({name:'Major League Soccer',area:{name:'United States'}},'MLS'),true);assert.equal(match(dsLeague(league),'nonexistent'),false);
});
