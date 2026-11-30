(function () {
'use strict';
const D=JSON.parse(document.getElementById('catalog-data').textContent);
const meta=JSON.parse(document.getElementById('product-meta').textContent);
const $=id=>document.getElementById(id);
const cards=new Map(Array.from(document.querySelectorAll('#grid .card')).map(card=>[D[Number(card.dataset.id)][8],card]));
const bySku=new Map(D.map(d=>[d[8],d]));
const selected=new Set();
const storageKey='medsi2027-compare';
const dialog=$('compareDialog');
const money=value=>value==null?'Нужен расчёт':value.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
const unit=d=>meta[d[8]].isSet?'за набор':'за шт.';
const quantity=(d,n)=>meta[d[8]].isSet?'Наборов: '+n:n+' шт.';
const reference=(d,n)=>d[9] ? ({25:d[9][1],100:d[9][2],300:d[9][3]}[n]??null) : n===100?d[4]:null;
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=text;return el;}
try {const saved=JSON.parse(sessionStorage.getItem(storageKey)||'[]');if(Array.isArray(saved))saved.filter(sku=>bySku.has(sku)).slice(0,3).forEach(sku=>selected.add(sku));}catch(error){}
function persist(){try{sessionStorage.setItem(storageKey,JSON.stringify(Array.from(selected)));}catch(error){}}
function remove(sku){selected.delete(sku);persist();refresh();if(dialog.open){if(!selected.size)dialog.close();else renderTable();}}
function openComparison(){
  if(selected.size<2)return;
  renderTable();
  if(typeof dialog.showModal==='function')dialog.showModal();
  else {dialog.setAttribute('open','');dialog.scrollIntoView({block:'center'});}
}
function refresh(message){
  const fragment=document.createDocumentFragment();
  for(const sku of selected){
    const d=bySku.get(sku),pick=node('div','compare-pick');
    const img=node('img');img.src=cards.get(sku).querySelector('.picture img').getAttribute('src');img.alt='';img.width=40;img.height=40;
    const title=node('span','compare-pick-label',d[8]+' · '+d[0]);
    const button=node('button','compare-remove','×');button.type='button';button.setAttribute('aria-label','Убрать из сравнения: '+d[0]);button.addEventListener('click',()=>remove(sku));
    pick.append(img,title,button);fragment.append(pick);
  }
  $('comparePicks').replaceChildren(fragment);
  $('compareTray').hidden=selected.size===0;
  $('compareOpen').disabled=selected.size<2;
  $('compareOpen').textContent='Сравнить ('+selected.size+')';
  $('compareMessage').textContent=message||(selected.size===1?'Добавьте ещё один или два варианта кнопкой «Сравнить» в карточке.':'Единый тираж, цены, образцы и комплектация — рядом в одной таблице.');
  cards.forEach((card,sku)=>{
    const button=card.querySelector('[data-compare]'),chosen=selected.has(sku);
    button.setAttribute('aria-pressed',String(chosen));
    button.textContent=chosen?'Убрать из сравнения':'Сравнить';
    const open=card.querySelector('[data-compare-open]');
    open.hidden=!(chosen&&selected.size>=2);open.textContent='Открыть сравнение ('+selected.size+')';
    const feedback=card.querySelector('.compare-feedback');if(feedback)feedback.remove();
  });
}
function renderTable(){
  const products=Array.from(selected).map(sku=>bySku.get(sku)),q=Number($('compareQty').value);
  const table=node('table','comparison-table');
  const caption=node('caption','comparison-caption','Сравнение по каталожным ценам · тираж '+q+' единиц');table.append(caption);
  const head=node('thead'),headRow=node('tr');
  const first=node('th',null,'Изделие');first.scope='col';headRow.append(first);
  products.forEach(d=>{
    const th=node('th');th.scope='col';
    const img=node('img','comparison-image');img.src=cards.get(d[8]).querySelector('.picture img').getAttribute('src');img.alt=meta[d[8]].stage+': '+d[0];img.width=150;img.height=120;
    th.append(img,node('span','comparison-sku',d[8]),node('strong','comparison-name',d[0]));
    const removeButton=node('button','comparison-remove','Убрать');removeButton.type='button';removeButton.setAttribute('aria-label','Убрать из сравнения: '+d[0]);removeButton.addEventListener('click',()=>remove(d[8]));th.append(removeButton);headRow.append(th);
  });head.append(headRow);table.append(head);
  const body=node('tbody');
  const rows=[
    ['Тираж',d=>quantity(d,q)+(meta[d[8]].isSet?' · 3 изделия в наборе':'')],
    ['Цена за единицу',d=>money(reference(d,q))+(reference(d,q)==null?'':' '+unit(d))],
    ['Сумма партии',d=>money(reference(d,q)==null?null:Math.round(reference(d,q)*q*100)/100)],
    ['Один образец',d=>money(d[9]?d[9][0]:null)+(meta[d[8]].isSet?' за набор':'')],
    ['Технология',d=>meta[d[8]].material],
    ['Габариты',d=>meta[d[8]].dimensionsLabel],
    ['Описание и комплектация',d=>d[6]],
    ['Упаковка',d=>meta[d[8]].packaging],
    ['Условия цены',d=>meta[d[8]].priceNote],
    ['Коллекция',d=>meta[d[8]].collectionLabel],
    ['Изображение',d=>meta[d[8]].stage],
    ['Ваше решение',d=>cards.get(d[8]).dataset.status]
  ];
  rows.forEach(([label,getValue])=>{const row=node('tr');const th=node('th',null,label);th.scope='row';row.append(th);products.forEach(d=>row.append(node('td',null,getValue(d))));body.append(row);});
  const actions=node('tr');const title=node('th',null,'Продолжить выбор');title.scope='row';actions.append(title);
  products.forEach(d=>{
    const cell=node('td'),link=node('a','button','К изделию');link.href='#product-'+d[8];
    link.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();dialog.close();$('all').click();
      const card=cards.get(d[8]);card.scrollIntoView({block:'start'});card.querySelector('h3').focus({preventScroll:true});
      history.replaceState(null,'','#product-'+encodeURIComponent(d[8]));
    });cell.append(link);actions.append(cell);
  });body.append(actions);table.append(body);$('compareContent').replaceChildren(table);
}
cards.forEach((card,sku)=>{
  const open=node('button','compare-open-local','Открыть сравнение');open.type='button';open.hidden=true;open.dataset.compareOpen='';open.addEventListener('click',openComparison);card.querySelector('.card-secondary-actions').append(open);
  card.querySelector('[data-compare]').addEventListener('click',()=>{
    if(selected.has(sku)){remove(sku);return;}
    if(selected.size>=3){
      refresh('В сравнении уже три изделия. Уберите одно, чтобы добавить другое.');
      const feedback=node('p','compare-feedback','В сравнении уже 3 изделия. Откройте таблицу и уберите одно.');feedback.setAttribute('role','status');card.querySelector('.card-secondary-actions').after(feedback);
      open.hidden=false;open.textContent='Открыть сравнение (3)';return;
    }
    selected.add(sku);persist();refresh();
  });
});
$('compareOpen').addEventListener('click',openComparison);
$('compareClear').addEventListener('click',()=>{selected.clear();persist();refresh();});
$('compareQty').addEventListener('input',renderTable);
$('compareClose').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
refresh();
})();
