// Shared renderer for every league, squad and player-statistics table.
// The translation callback is deliberately distinct from the HTML row nodes.
export function renderTable(headers,rows,{document:doc,translate}){
 const wrap=doc.createElement('div');wrap.className='table-scroll';
 const table=doc.createElement('table'),head=doc.createElement('thead'),headerRow=doc.createElement('tr');
 for(const label of headers){const th=doc.createElement('th');th.scope='col';th.textContent=translate(label);headerRow.append(th)}
 head.append(headerRow);table.append(head);
 const body=doc.createElement('tbody');
 for(const row of rows){
  const bodyRow=doc.createElement('tr');
  for(const cell of row){const td=doc.createElement('td');if(cell instanceof doc.defaultView.Node)td.append(cell);else td.textContent=translate(cell??'–');bodyRow.append(td)}
  body.append(bodyRow);
 }
 table.append(body);wrap.append(table);return wrap;
}
