import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {leagueFixtures} from '../public/fixture-order.js';
import {createIntegrations} from '../integrations.mjs';

test('league matchday shows only upcoming EAT fixtures, ordered by kickoff',()=>{
  const now=Date.parse('2026-12-05T05:00:00Z');
  const match=(id,utcDate,status='TIMED')=>({id,utcDate,status});
  const fixtures=[
    match(1,'2026-12-04T22:00:00Z','FINISHED'),
    match(2,'2026-12-05T12:00:00Z'),
    match(3,'2026-12-05T21:15:00Z'),
    match(4,'2026-12-05T09:00:00Z','SCHEDULED'),
    match(5,'2026-12-05T04:00:00Z'),
    match(6,'2026-12-05T11:00:00Z','POSTPONED'),
    match(7,'2026-12-05T10:00:00Z','IN_PLAY'),
    match(8,'2026-12-05T12:30:00Z','FINISHED')
  ];
  const ids=(filter,time=now)=>leagueFixtures(fixtures,filter,time).map(m=>m.id);
  assert.deepEqual(ids('Today'),[4,2]);
  assert.deepEqual(ids('Upcoming'),[4,2,3]);
  assert.deepEqual(ids('Finished'),[1,8]);
  assert.deepEqual(ids('Today',Date.parse('2026-12-05T21:00:00Z')),[3]);
});

test('upcoming summaries add supplied venue and referee without drawing unavailable rows',async()=>{
  const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  const render=vm.runInNewContext(source.slice(source.indexOf('function matchReferee('),source.indexOf('function statsPanel('))+
    '\n({matchInformation,addMatchInformation})',{
      panel:()=>({rows:[],append(...rows){this.rows.push(...rows)}}),
      fact:(label,value)=>({label,value}),fullDate:()=>'',clock:()=>'6:00 PM',
      api:async path=>{assert.equal(path,'/api/matches/1/rich?view=summary');return {venue:'Fixture stadium',referees:[{name:'Verified official',type:'REFEREE'}]}},
      epoch:2,matchStore:new Map(),isLive:()=>false,finished:m=>m.status==='FINISHED'
    });
  const match={id:1,status:'TIMED',competition:{name:'League'},halfTime:{home:0,away:0}};
  const panel=render.matchInformation(match);
  assert.deepEqual(panel.rows.map(row=>row.label),['Competition','Date','Kickoff']);
  panel.replaceWith=updated=>panel.updated=updated;
  await render.addMatchInformation(match,panel,1);
  assert.equal(panel.updated,undefined);
  await render.addMatchInformation(match,panel,2);
  assert.deepEqual(panel.updated.rows.slice(3),[
    {label:'Venue',value:'Fixture stadium'},{label:'Referee',value:'Verified official'}]);
  assert.equal(render.matchInformation({...match,status:'FINISHED'}).rows.at(-1).value,'0 : 0');
});

test('Sportmonks summary uses fixture venue without asking for live statistics or lineups',async()=>{
  const utcDate='2026-12-05T15:00:00Z';
  const match={id:1,utcDate,home:{name:'Home City'},away:{name:'Away United'}};
  const fixture={id:100,starting_at_timestamp:Date.parse(utcDate)/1000,venue:{name:'Provider stadium'},participants:[
    {id:10,name:'Home City',meta:{location:'home'}},{id:20,name:'Away United',meta:{location:'away'}}
  ]};
  const integration=createIntegrations({sportmonksKey:'test',fetcher:async url=>{
    if(url.includes('/fixtures/date/'))return Response.json({data:[fixture]});
    assert.equal(new URL(url).searchParams.get('include'),'participants;venue');
    return Response.json({data:fixture});
  }});
  assert.equal((await integration.details(match,true)).venue,'Provider stadium');
});
