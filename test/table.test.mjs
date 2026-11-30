import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderTable} from '../public/table.js';
import {translate} from '../public/i18n.js';
// Minimal DOM contract; execute the same renderer used by the browser, not a source-text check.
class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';}
 append(...nodes){this.children.push(...nodes)}
}
const document={createElement:tag=>new Node(tag),defaultView:{Node}};
for(const lang of ['en','am']){
 test('standings table renders text, numeric values and club links in '+lang,()=>{
  const club=new Node('button');club.textContent='Arsenal';const chips=new Node('div');chips.textContent='W D';
  const wrap=renderTable(['#','Club','P','Pts','Form'],[[1,club,12,29,chips],[2,'City',0,null,'–']],{document,translate:v=>translate(lang,v)});
  assert.equal(wrap.className,'table-scroll');
  const [head,body]=wrap.children[0].children;
  assert.equal(head.children[0].children[1].textContent,translate(lang,'Club'));
  assert.equal(head.children[0].children[1].scope,'col');
  const [first,second]=body.children;
  assert.equal(first.children[0].textContent,1);
  assert.equal(first.children[1].children[0],club);
  assert.equal(first.children[3].textContent,29);
  assert.equal(first.children[4].children[0],chips);
  assert.equal(second.children[2].textContent,0);
  assert.equal(second.children[3].textContent,'–');
 });
}
test('squad and scorer tables render ordinary strings alongside clickable controls',()=>{
 const player=new Node('button');player.textContent='Player A';
 const table=renderTable(['#','Player','Position'],[[1,player,'Forward']],{document,translate:v=>translate('am',v)});
 const cell=table.children[0].children[1].children[0].children;
 assert.equal(cell[1].children[0],player);assert.equal(cell[2].textContent,'አጥቂ');
});
