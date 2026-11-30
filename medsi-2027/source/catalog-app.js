(function () {
'use strict';
const D = JSON.parse(document.getElementById('catalog-data').textContent);
const key = 'medsi2027-v1';
const baseKey = key+'-v4-base';
const recordPrefix = key+'-v4-record:';
const reviewerPrefix = key+'-v4-reviewer:';
const briefPrefix = key+'-v5-brief:';
const briefFields = ['budgetLimit','deadline','projectNote'];
const fieldGroups = {status:['status'],seriesPrice:['price','manual'],qty:['qty'],samples:['samples'],note:['note'],samplePrice:['samplePrice','sampleManual']};
const formUrl = 'https://docs.google.com/forms/d/e/1FAIpQLSdTXim8oUZDWLDE4Hcbke0JPsxaWJpyLf11hNDdrmwng2Udag/viewform';
const $ = id => document.getElementById(id);
const statuses = ['На рассмотрении','Согласовано','На доработку','Отклонено'];
const hasOwn = (obj,field) => Object.prototype.hasOwnProperty.call(obj,field);
const isRecord = value => value!==null && typeof value==='object' && !Array.isArray(value);
const validQuantity = value => Number.isSafeInteger(value) && value>=0;
const cents = value => Math.round(value*100);
const validPrice = value => typeof value==='number' && Number.isFinite(value) && value>=0 && Number.isSafeInteger(cents(value)) && Math.abs(value*100-cents(value))<0.00001;
const cards = new Map(Array.from(document.querySelectorAll('#grid .card')).map(card=>[Number(card.dataset.id),card]));
const originalOrder = Array.from(cards.keys());
const skuIndexes = new Map(D.map((d,i)=>[d[8],i]));
const invalidFields = new Map();
const unsavedPatches = new Map();
const pendingBrief = new Map();
let pendingReviewer = null;
let S = {}, B=emptyBrief(), imagesOnly=false, budgetOnly=false, attentionOnly=false, currentSort='catalog', submitVisible=false, storageSyncTimer=null;
let productMeta = {};
try {const value=JSON.parse($('product-meta')?.textContent||'{}');if(isRecord(value))productMeta=value;} catch(error) {}
let formConfig = {url:formUrl,reviewerEntry:null,summaryEntry:null};
try {
  const config=JSON.parse($('form-config')?.textContent||'null');
  if(isRecord(config)){
    const candidate=new URL(config.url||formUrl);
    if(candidate.protocol==='https:')formConfig.url=candidate.href;
    const entry=value=>/^entry\.\d+$/.test(String(value||''))?String(value):null;
    formConfig.reviewerEntry=entry(config.reviewerEntry);formConfig.summaryEntry=entry(config.summaryEntry);
  }
} catch(error) {}
function meta(d){return productMeta[d[8]]||{};}
function isSet(d){return typeof meta(d).isSet==='boolean'?meta(d).isSet:['MD-16','A08'].includes(d[8]);}
function countText(value){return value.toLocaleString('ru-RU');}
function setWord(value){const n=typeof value==='bigint'?Number(value%100n):value%100;return n%10===1&&n!==11?'набор':n%10>=2&&n%10<=4&&(n<12||n>14)?'набора':'наборов';}
function quantityText(value,d){return countText(value)+' '+(isSet(d)?setWord(value):'шт.');}
function emptyBrief(){return {budgetLimit:null,deadline:'',projectNote:''};}
function validDeadline(value){
  if(typeof value!=='string')return false;
  if(value==='')return true;
  if(!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function assertBrief(value){
  if(!isRecord(value)||Object.keys(value).some(field=>!briefFields.includes(field)))throw Error('Некорректные общие параметры запроса.');
  const brief=Object.assign(emptyBrief(),value);
  if(brief.budgetLimit!==null&&!validPrice(brief.budgetLimit))throw Error('Лимит бюджета должен быть неотрицательной суммой, не более двух знаков после запятой.');
  if(!validDeadline(brief.deadline))throw Error('Укажите существующую дату в формате ГГГГ-ММ-ДД или оставьте срок пустым.');
  if(typeof brief.projectNote!=='string'||brief.projectNote.length>3000)throw Error('Общие пожелания должны быть текстом длиной до 3000 символов.');
  return brief;
}
function withPendingBrief(brief){const result=Object.assign(emptyBrief(),brief);pendingBrief.forEach((value,field)=>{result[field]=value;});return result;}
function hasPendingChanges(){return unsavedPatches.size>0||pendingBrief.size>0||pendingReviewer!==null;}
function refreshBriefInputs(force){
  briefFields.forEach(field=>{const input=$(field);if(input&&(force||document.activeElement!==input&&!invalidFields.has(input)))input.value=B[field]===null?'':B[field];});
}
function normalize(value,d){
  const v=isRecord(value)?value:{};
  const price=validPrice(v.price)?v.price:v.price===null?null:d[4];
  const manual=(typeof v.manual==='boolean'?v.manual:hasOwn(v,'price'))&&validPrice(v.price);
  const samplePrice=validPrice(v.samplePrice)?v.samplePrice:null;
  const sampleManual=(typeof v.sampleManual==='boolean'?v.sampleManual:hasOwn(v,'samplePrice'))&&validPrice(v.samplePrice);
  return {status:statuses.includes(v.status)?v.status:statuses[0],price:price,qty:validQuantity(v.qty)?v.qty:100,samples:validQuantity(v.samples)?v.samples:0,note:typeof v.note==='string'?v.note:'',manual:manual,samplePrice:samplePrice,sampleManual:sampleManual};
}
function assertState(value,d,required){
  if(!isRecord(value))throw Error('Некорректная запись изделия.');
  if((required||hasOwn(value,'status'))&&!statuses.includes(value.status))throw Error('Неизвестное решение.');
  for(const field of ['qty','samples'])if((required&&field==='qty'||hasOwn(value,field))&&!validQuantity(value[field]))throw Error('Тираж и число образцов должны быть целыми неотрицательными числами.');
  for(const field of ['price','samplePrice'])if(hasOwn(value,field)&&value[field]!==null&&!validPrice(value[field]))throw Error('Цена должна быть неотрицательной, не более двух знаков после запятой.');
  for(const field of ['manual','sampleManual'])if(hasOwn(value,field)&&typeof value[field]!=='boolean')throw Error('Некорректный режим расчёта цены.');
  if(hasOwn(value,'note')&&typeof value.note!=='string')throw Error('Комментарий должен быть текстом.');
  if(value.manual===true&&!validPrice(value.price)||value.sampleManual===true&&!validPrice(value.samplePrice))throw Error('Для ручного расчёта нужна корректная цена.');
  const result=normalize(value,d);
  if(calculateLine(d,result).overflow)throw Error('Сумма слишком велика для точного расчёта. Уменьшите цену или количество.');
  return result;
}
function val(i){return S[i]||normalize(null,D[i]);}
function money(n){return n==null?'Уточнить':n.toLocaleString('ru-RU',{minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2})+' ₽';}
function refPrice(d,q){if(d[9])return q===25?d[9][1]:q===100?d[9][2]:q===300?d[9][3]:null;return q===100?d[4]:null;}
function effective(d,v){return v.manual?v.price:refPrice(d,v.qty);}
function effectiveSample(d,v){return v.sampleManual?v.samplePrice:d[9]?d[9][0]:null;}
function costPart(quantity,price){
  if(quantity===0)return {knownCents:0,unknown:false,overflow:false};
  if(price==null)return {knownCents:0,unknown:true,overflow:false};
  const total=cents(price)*quantity;
  return Number.isSafeInteger(total)?{knownCents:total,unknown:false,overflow:false}:{knownCents:0,unknown:true,overflow:true};
}
function calculateLine(d,v){
  const series=costPart(v.qty,effective(d,v)),samples=costPart(v.samples,effectiveSample(d,v));
  const total=series.knownCents+samples.knownCents;
  const overflow=series.overflow||samples.overflow||!Number.isSafeInteger(total);
  const unknown=series.unknown||samples.unknown||overflow;
  return {series:series,samples:samples,knownCents:Number.isSafeInteger(total)?total:0,unknown:unknown,overflow:overflow,total:unknown?null:total/100};
}
function seriesCost(d,v){const part=calculateLine(d,v).series;return part.unknown?null:part.knownCents/100;}
function sampleCost(d,v){const part=calculateLine(d,v).samples;return part.unknown?null:part.knownCents/100;}
function amount(d,v){return calculateLine(d,v).total;}
function designOnly(v){return v.status==='Согласовано'&&v.qty===0&&v.samples===0;}
function unknownParts(line){return [line.series.unknown?'цену тиража':null,line.samples.unknown?'цену образцов':null,line.overflow?'слишком большую сумму':null].filter(Boolean).join(' и ');}
function lineTotalText(d,v){
  const line=calculateLine(d,v);
  if(designOnly(v))return 'Только дизайн · тираж не задан';
  if(!line.unknown)return money(line.total);
  return (line.knownCents?money(line.knownCents/100)+' + уточнить ': 'Уточнить ')+unknownParts(line);
}
function seriesText(d,v){return v.qty===0?'Тираж: 0 · 0 ₽':'Тираж: '+quantityText(v.qty,d)+' × '+money(effective(d,v))+' = '+money(seriesCost(d,v))+(v.manual?' · цена задана вручную':'');}
function samplesText(d,v){return v.samples===0?'Образцы: 0 · 0 ₽':'Образцы: '+quantityText(v.samples,d)+' × '+money(effectiveSample(d,v))+' = '+money(sampleCost(d,v))+(v.sampleManual?' · цена задана вручную':'');}
function planText(d,v){return designOnly(v)?'Только дизайн · тираж не задан':'Тираж: '+quantityText(v.qty,d)+(v.samples?' · образцы: '+quantityText(v.samples,d):'')+'\nИтого: '+lineTotalText(d,v);}
function summarizeBudget(items){
  let knownCents=0,missing=0,overflow=false,units=0n,sets=0n;
  D.forEach((d,i)=>{const v=items[i]||normalize(null,d);if(v.status!=='Согласовано')return;const line=calculateLine(d,v);knownCents+=line.knownCents;if(line.unknown)missing++;overflow=overflow||line.overflow||!Number.isSafeInteger(knownCents);if(isSet(d))sets+=BigInt(v.qty);else units+=BigInt(v.qty);});
  return {knownCents:knownCents,missing:missing,overflow:overflow,units:units,sets:sets};
}
function budgetText(budget){return money(budget.knownCents/100)+(budget.missing?' + стоимость уточняется у '+budget.missing+' поз.':'');}
function totalQuantityText(budget){return [budget.units>0n?countText(budget.units)+' шт.':null,budget.sets>0n?countText(budget.sets)+' '+setWord(budget.sets):null].filter(Boolean).join(' · ')||'0 шт.';}
function limitSummary(budget,brief){
  const request=assertBrief(brief),limit=request.budgetLimit;
  if(limit===null)return {state:'neutral',text:'Общий лимит бюджета не задан.',percent:null,remainingCents:null,overCents:0,partial:budget.missing>0};
  const limitCents=cents(limit),known=budget.knownCents,partial=budget.missing>0;
  if(budget.overflow||!Number.isSafeInteger(known)||known<0)return {state:'partial',text:'Лимит: '+money(limit)+'. Сумма слишком велика для точного сравнения; уточните цены и количества.',percent:0,remainingCents:null,overCents:0,partial:true};
  const percent=limitCents===0?(known>0?100:0):Math.min(1,known/limitCents)*100;
  const difference=limitCents-known;
  const lead=(partial?'Известная часть согласованных: ':'Согласованные позиции: ')+money(known/100)+' при лимите '+money(limit)+'. ';
  if(difference<0)return {state:'over',text:lead+(partial?'Известная часть уже превышает лимит на ':'Превышение лимита: ')+money(-difference/100)+'.'+(partial?' Полная стоимость ещё уточняется.':''),percent:percent,remainingCents:partial?null:0,overCents:-difference,partial:partial};
  if(partial)return {state:'partial',text:lead+'Полная стоимость уточняется; доступный остаток пока не рассчитан.',percent:percent,remainingCents:null,overCents:0,partial:true};
  return {state:'within',text:lead+(difference===0?'Лимит полностью использован.':'Остаток бюджета: '+money(difference/100)+'.'),percent:percent,remainingCents:difference,overCents:0,partial:false};
}
function briefLines(brief,budget){
  const lines=[];
  if(brief.budgetLimit!==null){lines.push('Общий лимит бюджета: '+money(brief.budgetLimit));if(budget)lines.push(limitSummary(budget,brief).text);}
  if(brief.deadline)lines.push('Желаемая дата готовности: '+brief.deadline.split('-').reverse().join('.'));
  if(brief.projectNote.trim())lines.push('Общие пожелания: '+brief.projectNote.trim());
  return lines;
}
function renderBudgetLimit(budget){
  const result=limitSummary(budget,B),status=$('budgetStatus'),meter=$('budgetMeter'),fill=$('budgetMeterFill');
  if(status){status.hidden=B.budgetLimit===null;status.textContent=result.text;status.dataset.state=result.state;}
  if(meter){meter.hidden=B.budgetLimit===null;meter.dataset.state=result.state;meter.setAttribute('role','meter');meter.setAttribute('aria-label','Использование общего лимита бюджета');meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax','100');meter.setAttribute('aria-valuenow',String(Number((result.percent||0).toFixed(1))));meter.setAttribute('aria-valuetext',result.text);}
  if(fill)fill.style.width=(result.percent||0)+'%';
}
function attentionIssues(d,v){
  const issues=[];
  if(v.status==='Согласовано'){
    const line=calculateLine(d,v);
    if(line.series.unknown)issues.push({field:'price',label:'Уточнить цену тиража'});
    if(line.samples.unknown)issues.push({field:'samplePrice',label:'Уточнить цену образцов'});
    if(designOnly(v))issues.push({field:'qty',label:'Уточнить тираж — пока согласован дизайн'});
  }
  if(v.status==='На доработку'&&!v.note.trim())issues.push({field:'note',label:'Добавить пожелания к доработке'});
  return issues;
}
function attentionItems(items){return originalOrder.map(i=>({i:i,d:D[i],v:items[i]||normalize(null,D[i])})).map(item=>Object.assign(item,{issues:attentionIssues(item.d,item.v)})).filter(item=>item.issues.length>0);}
function renderReviewChecks(){
  const items=attentionItems(S),container=$('reviewChecks'),filter=$('needsAttention');
  if(filter){filter.textContent='Нужно уточнить · '+items.length;filter.setAttribute('aria-pressed',String(attentionOnly));}
  if(!container)return;container.hidden=items.length===0;
  const fragment=document.createDocumentFragment();
  if(items.length){
    fragment.append(elementWithText('h4','','Можно уточнить · '+items.length),elementWithText('p','','Текущие решения можно отправить организатору и согласовать эти детали позже.'));
    const list=document.createElement('ul');
    items.forEach(({i,d,issues})=>{
      const row=document.createElement('li'),label=issues.length>1?'Уточнить цены тиража и образцов':issues[0].label;
      const action=elementWithText('button','review-check-action',label+' · '+d[8]);action.type='button';action.setAttribute('aria-label',label+': '+d[8]+' — '+d[0]);action.addEventListener('click',()=>focusProduct(i,issues[0].field));row.append(action);list.append(row);
    });fragment.append(list);
  }
  container.replaceChildren(fragment);
}
function recordKey(generation,i){return recordPrefix+encodeURIComponent(generation)+':'+encodeURIComponent(D[i][8]);}
function briefKey(generation,field){return briefPrefix+encodeURIComponent(generation)+':'+field;}
function readSnapshot(){
  const warnings=[];let storageError=false,invalidLegacy=false;
  const read=name=>{try{return localStorage.getItem(name);}catch(error){storageError=true;return null;}};
  const parse=(raw,label)=>{if(raw===null)return null;try{return JSON.parse(raw);}catch(error){warnings.push(label);return null;}};
  let generation='legacy',items={},reviewer='Денис',brief=emptyBrief();
  const rawBase=read(baseKey),base=parse(rawBase,'Не удалось прочитать сохранённую базу решений.');
  if(isRecord(base)&&[4,5].includes(base.version)&&typeof base.generation==='string'&&isRecord(base.items)&&typeof base.reviewer==='string'){
    generation=base.generation;reviewer=base.reviewer;
    if(base.version===5)try{brief=assertBrief(base.brief);}catch(error){warnings.push('Не удалось восстановить общие параметры запроса.');}
    D.forEach((d,i)=>{if(hasOwn(base.items,i))try{items[i]=assertState(base.items[i],d,false);}catch(error){warnings.push('Повреждены данные '+d[8]+'.');}});
  }else{
    if(rawBase!==null)warnings.push('Формат сохранённой базы решений не поддерживается.');
    const raw=read(key),legacy=parse(raw,'Не удалось прочитать прежний черновик.');
    if(raw!==null&&!isRecord(legacy)){invalidLegacy=true;warnings.push('Прежний черновик повреждён; исходная запись сохранена.');}
    if(isRecord(legacy))D.forEach((d,i)=>{if(hasOwn(legacy,i))try{items[i]=assertState(legacy[i],d,false);}catch(error){invalidLegacy=true;warnings.push('Повреждены данные '+d[8]+'.');}});
    const oldReviewer=read(key+'-reviewer');if(oldReviewer!==null)reviewer=oldReviewer;
  }
  D.forEach((d,i)=>{
    const raw=read(recordKey(generation,i));if(raw===null)return;
    const record=parse(raw,'Не удалось прочитать изменения '+d[8]+'.');
    try{if(!isRecord(record)||record.sku!==d[8])throw Error('record');items[i]=assertState(record.value,d,false);}catch(error){warnings.push('Не удалось восстановить изменения '+d[8]+'.');}
  });
  // Independent field groups prevent simultaneous edits of one SKU from losing a
  // comment when another tab changes its quantity. Price and its manual/auto flag
  // share one atomic group so they always describe the same calculation mode.
  D.forEach((d,i)=>Object.entries(fieldGroups).forEach(([group,fields])=>{
    const raw=read(recordKey(generation,i)+':field:'+group);if(raw===null)return;
    const record=parse(raw,'Не удалось прочитать поле '+d[8]+'.');
    try{
      if(!isRecord(record)||record.sku!==d[8]||!isRecord(record.value)||fields.some(field=>!hasOwn(record.value,field)))throw Error('field');
      const patch={};fields.forEach(field=>{patch[field]=record.value[field];});
      items[i]=assertState(Object.assign({},items[i]||normalize(null,d),patch),d,false);
    }catch(error){warnings.push('Не удалось восстановить поле '+d[8]+'.');}
  }));
  const savedReviewer=read(reviewerPrefix+encodeURIComponent(generation));if(savedReviewer!==null)reviewer=savedReviewer;
  briefFields.forEach(field=>{
    const raw=read(briefKey(generation,field));if(raw===null)return;
    const record=parse(raw,'Не удалось прочитать параметр запроса '+field+'.');
    try{if(!isRecord(record)||record.version!==5||record.field!==field||!hasOwn(record,'value'))throw Error('brief');brief=assertBrief(Object.assign({},brief,{[field]:record.value}));}
    catch(error){warnings.push('Не удалось восстановить параметр запроса '+field+'.');}
  });
  if(storageError)warnings.push('Локальное хранилище недоступно. Сохраните JSON перед закрытием страницы.');
  return {generation:generation,items:items,reviewer:reviewer,brief:brief,warnings:Array.from(new Set(warnings)),storageError:storageError,invalidLegacy:invalidLegacy};
}
function withPending(items){
  const merged=Object.assign({},items);
  unsavedPatches.forEach((patch,i)=>{merged[i]=Object.assign({},merged[i]||normalize(null,D[i]),patch);});
  return merged;
}
function applySnapshot(snapshot){
  S=withPending(snapshot.items);B=withPendingBrief(snapshot.brief);refreshBriefInputs();
  const input=$('reviewer');
  if(pendingReviewer!==null)input.value=pendingReviewer;
  else if(document.activeElement!==input)input.value=snapshot.reviewer;
}
function draftStatus(text,error){const node=$('draftStatus')||$('message');node.textContent=text;node.classList.toggle('is-error',!!error);}
function writeCompatibility(){
  try{const snapshot=readSnapshot();if(snapshot.storageError)return;if(!snapshot.invalidLegacy)localStorage.setItem(key,JSON.stringify(snapshot.items));localStorage.setItem(key+'-reviewer',snapshot.reviewer);}catch(error){}
}
function flushPendingBrief(){
  for(const [field,value] of Array.from(pendingBrief))try{
    for(let attempt=0;attempt<2;attempt++){
      const snapshot=readSnapshot();assertBrief(Object.assign({},snapshot.brief,{[field]:value}));
      localStorage.setItem(briefKey(snapshot.generation,field),JSON.stringify({version:5,field:field,value:value,updatedAt:new Date().toISOString()}));
      const afterWrite=readSnapshot();if(!afterWrite.storageError&&afterWrite.generation===snapshot.generation){pendingBrief.delete(field);break;}
    }
  }catch(error){}
}
function persistBriefPatch(patch){
  const snapshot=readSnapshot(),candidate=assertBrief(Object.assign(withPendingBrief(snapshot.brief),patch));
  if(Object.keys(patch).some(field=>!briefFields.includes(field)))throw Error('Неизвестный параметр запроса.');
  B=candidate;Object.keys(patch).forEach(field=>pendingBrief.set(field,candidate[field]));flushPendingBrief();
  const latest=readSnapshot();applySnapshot(latest);
  const saved=!hasPendingChanges();
  draftStatus(saved?(latest.warnings.length?latest.warnings.join(' '):'Параметры запроса сохранены в этом браузере.'):'Есть изменения, сохранённые только на этой странице. Скачайте JSON перед закрытием.',!saved||latest.warnings.length>0);
  return saved;
}
function persistPatch(i,patch){
  let snapshot=readSnapshot();
  const candidate=withPending(snapshot.items);
  candidate[i]=assertState(Object.assign({},candidate[i]||normalize(null,D[i]),patch),D[i],false);
  if(summarizeBudget(candidate).overflow)throw Error('Общий бюджет слишком велик для точного расчёта.');
  S=candidate;unsavedPatches.set(i,Object.assign({},unsavedPatches.get(i)||{},patch));
  // Each SKU has independent atomic field groups. Re-read before every field patch, including retries
  // left in memory after a quota or privacy-mode error. A replacement import changes the
  // generation in one write; retry once if that happened while this edit was being saved.
  for(const [index,pending] of Array.from(unsavedPatches)){
    try{
      for(let attempt=0;attempt<2;attempt++){
        snapshot=readSnapshot();
        const latestValue=assertState(Object.assign({},snapshot.items[index]||normalize(null,D[index]),pending),D[index],false);
        for(const [group,fields] of Object.entries(fieldGroups))if(fields.some(field=>hasOwn(pending,field))){
          const value={};fields.forEach(field=>{value[field]=latestValue[field];});
          localStorage.setItem(recordKey(snapshot.generation,index)+':field:'+group,JSON.stringify({version:4,sku:D[index][8],updatedAt:new Date().toISOString(),value:value}));
        }
        const afterWrite=readSnapshot();
        if(!afterWrite.storageError&&afterWrite.generation===snapshot.generation){unsavedPatches.delete(index);break;}
      }
    }catch(error){}
  }
  flushPendingBrief();snapshot=readSnapshot();applySnapshot(snapshot);writeCompatibility();
  const saved=unsavedPatches.size===0;
  if(!hasPendingChanges())draftStatus(snapshot.warnings.length?snapshot.warnings.join(' '):'Черновик сохранён в этом браузере.',snapshot.warnings.length>0);
  else draftStatus('Есть изменения, сохранённые только на этой странице. Локальное хранилище недоступно: скачайте JSON перед закрытием.',true);
  return !hasPendingChanges();
}
function persistReviewer(){
  const name=$('reviewer').value;pendingReviewer=name;
  try{for(let attempt=0;attempt<2;attempt++){const snapshot=readSnapshot();localStorage.setItem(reviewerPrefix+encodeURIComponent(snapshot.generation),name);if(readSnapshot().generation===snapshot.generation){pendingReviewer=null;break;}}writeCompatibility();}
  catch(error){}
  flushPendingBrief();applySnapshot(readSnapshot());
  draftStatus(!hasPendingChanges()?'Черновик сохранён в этом браузере.':'Есть изменения, сохранённые только на этой странице. Скачайте JSON перед закрытием.',hasPendingChanges());
}
function reviewedItems(){return originalOrder.filter(i=>val(i).status!==statuses[0]).map(i=>({i:i,d:D[i],v:val(i)}));}
function elementWithText(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;node.textContent=text;return node;}
function fillPrintReview(card,d,v){
  let block=card.querySelector('.print-review');if(!block){block=document.createElement('div');block.className='print-review';card.querySelector('.card-body').append(block);}
  const line=calculateLine(d,v);
  block.replaceChildren(elementWithText('p','print-status','Решение: '+v.status),elementWithText('p','',seriesText(d,v)),elementWithText('p','',samplesText(d,v)),elementWithText('p','print-total','Итого по позиции: '+lineTotalText(d,v)));
  if(line.unknown)block.append(elementWithText('p','','Рассчитанная часть: '+money(line.knownCents/100)+'. Требуется уточнить '+unknownParts(line)+'.'));
  if(v.note)block.append(elementWithText('p','print-note','Комментарий: '+v.note));
}
function focusProduct(i,field){
  resetFilters();filterCards();const decision=cards.get(i).querySelector('.decision');decision.open=true;
  const target=field?decision.querySelector('[data-f="'+field+'"]'):decision.querySelector('summary');if(target)target.focus({preventScroll:true});
  if(field&&target)target.scrollIntoView({block:'center',behavior:'auto'});
}
function resetDecision(i,fromReview){
  changeRecord(i,{status:statuses[0]},true);
  if(fromReview){const heading=$('decisionCount');heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}
  else cards.get(i).querySelector('.quick button')?.focus({preventScroll:true});
}
function renderReview(items){
  const fragment=document.createDocumentFragment();
  statuses.slice(1).forEach(status=>{
    const selected=items.filter(item=>item.v.status===status);if(!selected.length)return;
    const group=document.createElement('section');group.className='review-group';group.append(elementWithText('h4','review-group-title',status+' · '+selected.length));
    selected.forEach(({i,d,v})=>{
      const row=document.createElement('article');row.className='review-row';
      const thumbnail=document.createElement('img');thumbnail.className='review-thumb';thumbnail.src=cards.get(i).querySelector('.picture img').getAttribute('src');thumbnail.alt='';thumbnail.width=96;thumbnail.height=96;thumbnail.loading='eager';
      const content=document.createElement('div');content.className='review-content';
      content.append(elementWithText('h3','review-title',d[0]),elementWithText('p','review-meta',d[8]+' · '+status),elementWithText('p','review-meta',seriesText(d,v)),elementWithText('p','review-meta',samplesText(d,v)));
      if(designOnly(v))content.append(elementWithText('p','review-meta','Только дизайн · тираж не задан'));
      if(v.note)content.append(elementWithText('p','review-note','Комментарий: '+v.note));
      const actions=document.createElement('div');actions.className='review-actions';
      const link=elementWithText('a','review-product-link','К изделию');link.href='#product-'+d[8];link.setAttribute('aria-label','К изделию: '+d[0]);link.addEventListener('click',()=>focusProduct(i));
      const reset=elementWithText('button','review-reset','Отменить решение');reset.type='button';reset.setAttribute('aria-label','Отменить решение: '+d[0]);reset.addEventListener('click',()=>resetDecision(i,true));
      actions.append(elementWithText('p','review-amount',lineTotalText(d,v)),link,reset);row.append(thumbnail,content,actions);group.append(row);
    });
    fragment.append(group);
  });
  $('reviewList').replaceChildren(fragment);$('reviewEmpty').hidden=items.length>0;
}
function refreshCard(i,fill){
  const card=cards.get(i),d=D[i],v=val(i);
  card.dataset.status=v.status;
  const badge=card.querySelector('[data-state]');badge.textContent=v.status;badge.hidden=v.status===statuses[0];
  card.querySelectorAll('.quick button[data-status]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.status===v.status)));
  card.querySelectorAll('[data-reset]').forEach(button=>{button.hidden=v.status===statuses[0];});
  if(fill)card.querySelectorAll('[data-f]').forEach(el=>{if(document.activeElement===el||invalidFields.has(el))return;const field=el.dataset.f;el.value=field==='price'?(v.manual?v.price:''):field==='samplePrice'?(v.sampleManual?v.samplePrice:''):v[field];});
  card.querySelector('[data-f="price"]').placeholder=money(refPrice(d,v.qty));
  const sampleInput=card.querySelector('[data-f="samplePrice"]');if(sampleInput)sampleInput.placeholder=money(d[9]?d[9][0]:null);
  const currentPrice=card.querySelector('[data-current-price]');if(currentPrice)currentPrice.textContent=money(effective(d,v));
  const label=card.querySelector('[data-price-label]');if(label)label.textContent=(v.manual?'Ваша цена · ':'')+(isSet(d)?'за набор':'за изделие')+' · '+(v.qty?'тираж '+quantityText(v.qty,d):'тираж не задан');
  const origin=card.querySelector('[data-price-origin]');if(origin)origin.textContent=v.manual?'Цена тиража задана вручную':effective(d,v)==null?'Введите цену выбранного тиража':'Цена для выбранного тиража';
  const plan=card.querySelector('[data-plan]');if(plan)plan.textContent=planText(d,v);
  card.querySelectorAll('[data-qty]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.qty)===v.qty)));
  card.querySelector('[data-total]').textContent='Сумма: '+lineTotalText(d,v);
  fillPrintReview(card,d,v);
}
function editableFocused(){const el=document.activeElement;return !!el&&(el.matches?.('input,textarea,select,[contenteditable="true"]')||false);}
function updateDock(){const visible=reviewedItems().length>0&&!submitVisible&&!editableFocused();$('reviewDock').hidden=!visible;document.body.classList.toggle('has-review',visible);}
function update(){
  if($('formFallback'))$('formFallback').hidden=true;
  const timestamp=new Date().toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК';
  const reviewed=reviewedItems(),counts=statuses.map(status=>D.filter((d,i)=>val(i).status===status).length),budget=summarizeBudget(S);
  $('progress').style.width=(100*reviewed.length/D.length)+'%';
  $('progressbar')?.setAttribute('aria-valuenow',String(reviewed.length));
  $('progressbar')?.setAttribute('aria-valuetext','Рассмотрено '+reviewed.length+' из '+D.length);
  $('reviewed').textContent='Рассмотрено '+reviewed.length+' из '+D.length+' · '+Math.round(100*reviewed.length/D.length)+'%';
  $('approved').textContent=counts[1];$('qty').textContent=totalQuantityText(budget);
  const visibleBudget=budget.missing&&budget.knownCents===0?'Уточняется':money(budget.knownCents/100);
  $('budget').textContent=visibleBudget;$('dockBudget').textContent=visibleBudget;
  if($('budgetTitle'))$('budgetTitle').textContent=budget.missing?'Рассчитанная часть':'Бюджет согласованных';
  for(const id of ['budgetMissing','dockMissing'])if($(id)){$(id).hidden=budget.missing===0;$(id).textContent='+ уточнить '+budget.missing+' поз.';}
  $('decisionCount').textContent='Решений: '+reviewed.length+' из '+D.length;$('dockCount').textContent=reviewed.length;
  $('reviewNotice').hidden=budget.missing===0;
  $('reviewNotice').textContent=budget.missing?'У '+budget.missing+' согласованных поз. требуется уточнить цену тиража или образцов. Рассчитанная часть '+money(budget.knownCents/100)+' уже включает все известные суммы.':'';
  const requestLines=briefLines(B,budget);
  if($('selectionPrintHeader'))$('selectionPrintHeader').textContent='МЕДСИ 2027 · Решения по коллекции\nСогласующий: '+$('reviewer').value+'\nДата: '+timestamp+'\nСогласовано: '+counts[1]+'; на доработку: '+counts[2]+'; отклонено: '+counts[3]+'\nБюджет согласованных: '+budgetText(budget)+(budget.missing?' (неполный)':'')+(requestLines.length?'\n\nПараметры запроса\n'+requestLines.join('\n'):'');
  $('send').disabled=reviewed.length===0;$('send').title=reviewed.length?'':'Сначала выберите решение хотя бы по одному изделию.';
  if(!reviewed.length&&!$('message').textContent)$('message').textContent='Сначала выберите решение хотя бы по одному изделию, затем переходите к отправке.';
  renderReview(reviewed);renderBudgetLimit(budget);renderReviewChecks();updateDock();
  const lines=['МЕДСИ 2027 — СВОДКА СОГЛАСОВАНИЯ','Согласующий: '+$('reviewer').value,'Дата: '+timestamp,'Решений: '+reviewed.length+' из '+D.length,'Согласовано: '+counts[1]+'; на доработку: '+counts[2]+'; отклонено: '+counts[3]+'; на рассмотрении: '+counts[0],'Бюджет согласованных: '+budgetText(budget),'Тираж согласованных: '+totalQuantityText(budget),''];
  if(requestLines.length)lines.push('ПАРАМЕТРЫ ЗАПРОСА',...requestLines,'');
  if(invalidFields.size)lines.unshift('ВНИМАНИЕ: '+invalidFields.size+' некорректных полей не сохранено. Ниже приведены последние корректные значения. Исправьте поля перед передачей результатов.','');
  if(!reviewed.length)lines.push('Решения пока не выбраны.');
  else statuses.slice(1).forEach(status=>{
    const group=reviewed.filter(item=>item.v.status===status);if(!group.length)return;lines.push(status.toLocaleUpperCase('ru-RU'));
    group.forEach(({i,d,v})=>{const line=calculateLine(d,v);lines.push('','ID '+(i+1)+' · '+d[8]+' — '+d[0]+' | '+status,seriesText(d,v),samplesText(d,v),'Итого по позиции: '+lineTotalText(d,v));if(line.unknown)lines.push('Рассчитанная часть: '+money(line.knownCents/100)+'; уточнить '+unknownParts(line));if(v.note)lines.push('Комментарий: '+v.note);});lines.push('');
  });
  $('summary').value=lines.join('\n');
}
function resetFilters(){imagesOnly=false;budgetOnly=false;attentionOnly=false;for(const id of ['collection','tech','filter'])$(id).value='Все';$('search').value='';if($('sort'))$('sort').value='catalog';}
function renderFilterChips(){
  const container=$('activeFilters');if(!container)return;const fragment=document.createDocumentFragment();
  const chip=(label,clear)=>{const button=elementWithText('button','filter-chip',label+' ×');button.type='button';button.setAttribute('aria-label','Снять фильтр: '+label);button.addEventListener('click',()=>{clear();filterCards();});fragment.append(button);};
  for(const id of ['collection','tech','filter'])if($(id).value!=='Все')chip($(id).value,()=>{$(id).value='Все';});
  if($('search').value.trim())chip('Поиск: '+$('search').value.trim(),()=>{$('search').value='';});
  if(imagesOnly)chip('С иллюстрациями',()=>{imagesOnly=false;});
  if(budgetOnly)chip('Основная до 200 ₽ · 100 шт.',()=>{budgetOnly=false;});
  if(attentionOnly)chip('Нужно уточнить',()=>{attentionOnly=false;});
  if($('sort')&&$('sort').value!=='catalog')chip('Сортировка: '+$('sort').selectedOptions[0].textContent,()=>{$('sort').value='catalog';});
  container.replaceChildren(fragment);container.hidden=!fragment.childNodes.length&&!container.childNodes.length;
}
function sortCards(){
  const mode=$('sort')?.value||'catalog';if(mode===currentSort)return;currentSort=mode;
  const order=originalOrder.slice();
  if(mode==='name')order.sort((a,b)=>D[a][0].localeCompare(D[b][0],'ru',{numeric:true}));
  if(mode==='price-asc'||mode==='price-desc')order.sort((a,b)=>{const x=refPrice(D[a],100),y=refPrice(D[b],100);if(x===null)return y===null?0:1;if(y===null)return -1;return mode==='price-asc'?x-y:y-x;});
  const active=document.activeElement,fragment=document.createDocumentFragment();order.forEach(i=>fragment.append(cards.get(i)));$('grid').append(fragment);
  if(active&&document.contains(active)&&active!==document.body)active.focus({preventScroll:true});
}
function filterCards(){
  const collection=$('collection').value,tech=$('tech').value,status=$('filter').value,search=$('search').value.trim().toLocaleLowerCase('ru-RU');let count=0;
  cards.forEach((card,i)=>{const d=D[i];const reference=refPrice(d,100);const searchable=[d[0],d[8],d[6],d[1],meta(d).material||''].join(' ').toLocaleLowerCase('ru-RU');const visible=(!imagesOnly||d[2]!=='Экспериментальная')&&(!budgetOnly||d[2]==='Основная'&&reference!==null&&reference<=200)&&(!attentionOnly||attentionIssues(d,val(i)).length>0)&&(collection==='Все'||d[2]===collection||(collection==='Ёлочные игрушки мастерской'&&meta(d).workshop))&&(tech==='Все'||d[1]===tech)&&(status==='Все'||val(i).status===status)&&searchable.includes(search);card.hidden=!visible;if(visible)count++;});
  $('workshopGuide').hidden=collection!=='Ёлочные игрушки мастерской';
  sortCards();$('visibleCount').textContent='Показано '+count+' из '+D.length;$('empty').hidden=count>0;
  $('all').setAttribute('aria-pressed',String(!imagesOnly&&!budgetOnly&&!attentionOnly&&collection==='Все'&&tech==='Все'&&status==='Все'&&!search));
  $('withImages').setAttribute('aria-pressed',String(imagesOnly));$('approvedOnly').setAttribute('aria-pressed',String(status==='Согласовано'));
  $('pendingOnly')?.setAttribute('aria-pressed',String(status===statuses[0]));$('budgetPicks')?.setAttribute('aria-pressed',String(budgetOnly));$('needsAttention')?.setAttribute('aria-pressed',String(attentionOnly));renderFilterChips();
}
function setFieldError(el,message){
  const field=el.dataset.f||el.id,card=el.closest('.card');const id='field-error-'+(card?card.dataset.id:'brief')+'-'+field;
  let node=$(id);
  el.setCustomValidity(message);el.setAttribute('aria-invalid',String(!!message));
  const descriptions=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(token=>token&&token!==id);
  if(message)descriptions.push(id);
  if(descriptions.length)el.setAttribute('aria-describedby',Array.from(new Set(descriptions)).join(' '));else el.removeAttribute('aria-describedby');
  if(message){invalidFields.set(el,message);if(!node){node=elementWithText('span','field-error','');node.id=id;el.parentNode.append(node);}node.textContent=message;node.hidden=false;draftStatus('Значение не сохранено: '+message,true);update();}
  else{invalidFields.delete(el);if(node)node.hidden=true;if(!invalidFields.size&&$('message').textContent.startsWith('Перед передачей результатов исправьте значение: '))$('message').textContent='';}
}
function clearAllFieldErrors(){Array.from(invalidFields.keys()).forEach(el=>setFieldError(el,''));}
function ensureValidInputs(){
  if(!invalidFields.size)return true;const [el,message]=invalidFields.entries().next().value;
  if(el.closest('.card')){resetFilters();filterCards();}
  const disclosure=el.closest('details');if(disclosure)disclosure.open=true;
  el.focus();el.reportValidity();$('message').textContent='Перед передачей результатов исправьте значение: '+message;return false;
}
function briefInputValue(el){
  const field=el.id;
  if(el.validity?.badInput)throw Error(field==='deadline'?'Укажите корректную дату или оставьте срок пустым.':'Введите корректный лимит бюджета.');
  const value=field==='budgetLimit'?(el.value.trim()===''?null:Number(el.value)):el.value;
  return assertBrief(Object.assign(emptyBrief(),{[field]:value}))[field];
}
function inputValue(el){
  const field=el.dataset.f;if(el.type!=='number')return el.value;
  if(el.validity.badInput)throw Error('Введите корректное число.');
  if(el.value.trim()===''){if(field==='price'||field==='samplePrice')return null;throw Error('Укажите количество. Введите 0, если тираж или образцы не нужны.');}
  const value=Number(el.value);
  if(field==='qty'||field==='samples'){if(!validQuantity(value))throw Error('Количество должно быть целым неотрицательным числом.');}
  else if(!validPrice(value))throw Error('Цена должна быть неотрицательной, не более двух знаков после запятой.');
  return value;
}
function changeRecord(i,patch,fill){
  const focusedCard=document.activeElement?.closest?.('.card');
  const before=Array.from($('grid').querySelectorAll('.card'));
  try{
    persistPatch(i,patch);cards.forEach((card,index)=>refreshCard(index,fill||index!==i));update();filterCards();
    if(focusedCard?.hidden){
      const index=before.indexOf(focusedCard),next=before.slice(index+1).concat(before.slice(0,index)).find(card=>!card.hidden);
      if(next)next.querySelector('.quick button[data-status]')?.focus({preventScroll:true});
      else{$('visibleCount').setAttribute('tabindex','-1');$('visibleCount').focus({preventScroll:true});}
    }else if(fill&&patch.status==='На доработку'&&!cards.get(i).hidden){cards.get(i).querySelector('.decision').open=true;cards.get(i).querySelector('[data-f="note"]').focus({preventScroll:true});}
    return true;
  }
  catch(error){draftStatus(error.message,true);return false;}
}
function getPrefilledUrl(){
  if(!formConfig.reviewerEntry||!formConfig.summaryEntry)return null;const url=new URL(formConfig.url),parameters=new URLSearchParams(url.search);
  parameters.set('usp','pp_url');parameters.set(formConfig.reviewerEntry,$('reviewer').value);parameters.set(formConfig.summaryEntry,$('summary').value);url.search=parameters.toString();return url.href;
}
async function copySummary(announce,refresh){
  if(announce===undefined)announce=true;if(refresh!==false)update();
  try{await navigator.clipboard.writeText($('summary').value);if(announce)$('message').textContent='Сводка скопирована. Вставьте её в Google Форму и нажмите «Отправить».';return true;}
  catch(error){$('summary').closest('details').open=true;$('summary').focus();$('summary').select();if(announce)$('message').textContent='Скопируйте выделенную сводку вручную и вставьте её в Google Форму.';return false;}
}
function openForm(url,prefilled){const fallback=$('formFallback');if(fallback){fallback.href=url;fallback.textContent=prefilled?'Открыть форму с решениями':'Открыть форму для вставки сводки';fallback.hidden=false;}try{window.open(url,'_blank','noopener');}catch(error){}}
function downloadFile(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportObject(){return {version:5,reviewer:$('reviewer').value,date:new Date().toISOString(),brief:Object.assign({},B),items:D.map((d,i)=>Object.assign({id:i+1,sku:d[8],name:d[0],unit:isSet(d)?'набор':'шт.'},val(i),{effectivePrice:effective(d,val(i)),effectiveSamplePrice:effectiveSample(d,val(i))}))};}
function csvCell(value){let text=value==null?'':typeof value==='number'&&!Number.isInteger(value)?value.toFixed(2).replace('.',','):String(value);if(typeof value==='string'&&(/^[\s\uFEFF]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
function csvContent(){
  const date=new Date().toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК';
  const rows=[['ID','SKU','Название','Единица','Решение','Тираж','Цена тиража, ₽/ед.','Цена тиража вручную','Стоимость тиража, ₽','Образцы','Цена образца, ₽/ед.','Цена образца вручную','Стоимость образцов, ₽','Рассчитанная часть, ₽','Полная сумма, ₽','Что требует уточнения','В бюджете согласованных, ₽','Комментарий','Согласующий','Дата, МСК']];
  D.forEach((d,i)=>{const v=val(i),line=calculateLine(d,v);rows.push([i+1,d[8],d[0],isSet(d)?'набор':'шт.',v.status,v.qty,effective(d,v),v.manual?'Да':'Нет',seriesCost(d,v),v.samples,effectiveSample(d,v),v.sampleManual?'Да':'Нет',sampleCost(d,v),line.knownCents/100,line.total,designOnly(v)?'Только дизайн · тираж не задан':line.unknown?unknownParts(line):'',v.status==='Согласовано'?line.knownCents/100:0,v.note,$('reviewer').value,date]);});
  const budget=summarizeBudget(S);rows.push(['','','ИТОГО СОГЛАСОВАНО','','Согласовано',totalQuantityText(budget),'','','','','','','',budget.knownCents/100,budget.missing?null:budget.knownCents/100,budget.missing?'Стоимость уточняется у '+budget.missing+' поз.':'',budget.knownCents/100,'',$('reviewer').value,date]);
  const addParameter=(label,value)=>{const row=Array(rows[0].length).fill('');row[2]=label;row[17]=value;row[18]=$('reviewer').value;row[19]=date;rows.push(row);};
  if(B.budgetLimit!==null){addParameter('ОБЩИЙ ЛИМИТ БЮДЖЕТА, ₽',B.budgetLimit);addParameter('СОСТОЯНИЕ ЛИМИТА',limitSummary(budget,B).text);}
  if(B.deadline)addParameter('ЖЕЛАЕМАЯ ДАТА ГОТОВНОСТИ',B.deadline);
  if(B.projectNote.trim())addParameter('ОБЩИЕ ПОЖЕЛАНИЯ',B.projectNote.trim());
  return '\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
}
function parseImport(obj){
  if(!isRecord(obj)||!Array.isArray(obj.items)||obj.items.length===0||obj.items.length>D.length)throw Error('В файле должен быть список изделий каталога.');
  if(hasOwn(obj,'version')&&(!Number.isInteger(obj.version)||obj.version<1||obj.version>5))throw Error('Версия файла не поддерживается.');
  if(hasOwn(obj,'reviewer')&&typeof obj.reviewer!=='string')throw Error('Имя согласующего должно быть текстом.');
  const brief=obj.version===5?assertBrief(obj.brief):emptyBrief();
  const next={};D.forEach((d,i)=>{next[i]=normalize(null,d);});const seen=new Set();
  for(const item of obj.items){
    if(!isRecord(item))throw Error('Некорректная запись изделия.');
    const id=Number.isInteger(item.id)?item.id-1:null;
    const i=typeof item.sku==='string'?skuIndexes.get(item.sku):id;
    if(!Number.isInteger(i)||!D[i]||seen.has(i)||hasOwn(item,'id')&&id!==i||item.name!==D[i][0])throw Error('SKU, номер или название изделия не совпадает с каталогом.');
    next[i]=assertState(item,D[i],true);seen.add(i);
  }
  if(summarizeBudget(next).overflow)throw Error('Общий бюджет слишком велик для точного расчёта.');
  return {items:next,reviewer:hasOwn(obj,'reviewer')?obj.reviewer:'Денис',brief:brief};
}
function replaceDraft(data){
  const generation=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const brief=assertBrief(data.brief);
  const base={version:5,generation:generation,reviewer:data.reviewer,items:data.items,brief:brief,createdAt:new Date().toISOString()};
  localStorage.setItem(baseKey,JSON.stringify(base));
  unsavedPatches.clear();pendingBrief.clear();pendingReviewer=null;S=data.items;B=brief;$('reviewer').value=data.reviewer;refreshBriefInputs();writeCompatibility();
}
function restoreAfterSelectionPrint(){document.body.classList.remove('printing-selection');}
/* Initialize catalog. */
const initialSnapshot=readSnapshot();applySnapshot(initialSnapshot);
if(initialSnapshot.warnings.length)draftStatus(initialSnapshot.warnings.join(' '),true);
else if(Object.keys(S).length||briefLines(B).length)draftStatus('Сохранённый черновик восстановлен в этом браузере.',false);
cards.forEach((card,i)=>{
  refreshCard(i,true);
  card.querySelectorAll('[data-f]').forEach(el=>{
    if(el.dataset.f==='price'||el.dataset.f==='samplePrice')el.step='0.01';
    el.addEventListener('input',()=>{
      try{const value=inputValue(el),field=el.dataset.f,patch={[field]:value};if(field==='price')patch.manual=value!==null;if(field==='samplePrice')patch.sampleManual=value!==null;
        assertState(Object.assign({},val(i),patch),D[i],false);setFieldError(el,'');if(!changeRecord(i,patch,false))setFieldError(el,'Не удалось применить значение. Проверьте величину общего бюджета.');
      }catch(error){setFieldError(el,error.message);}
    });
    el.addEventListener('blur',()=>{if(!invalidFields.has(el))refreshCard(i,true);});
  });
  card.querySelectorAll('.quick button[data-status]').forEach(button=>button.addEventListener('click',()=>changeRecord(i,{status:button.dataset.status},true)));
  card.querySelectorAll('[data-reset]').forEach(button=>button.addEventListener('click',()=>resetDecision(i,false)));
  card.querySelector('[data-auto]').addEventListener('click',()=>{setFieldError(card.querySelector('[data-f="price"]'),'');changeRecord(i,{manual:false},true);});
  card.querySelector('[data-sample-auto]')?.addEventListener('click',()=>{setFieldError(card.querySelector('[data-f="samplePrice"]'),'');changeRecord(i,{sampleManual:false},true);});
  card.querySelectorAll('[data-qty]').forEach(button=>button.addEventListener('click',()=>{setFieldError(card.querySelector('[data-f="qty"]'),'');changeRecord(i,{qty:Number(button.dataset.qty)},true);}));
  card.querySelector('[data-changeqty]')?.addEventListener('click',()=>{card.querySelector('.decision').open=true;card.querySelector('[data-f="qty"]').focus();});
  card.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{const link=card.querySelector('[data-zoom]');link.href=button.dataset.view;link.querySelector('img').src=button.dataset.view;card.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));renderReview(reviewedItems());}));
});
['collection','tech','filter','search','sort'].forEach(id=>$(id)?.addEventListener('input',filterCards));
$('all').addEventListener('click',()=>{resetFilters();filterCards();});
$('resetFilters')?.addEventListener('click',()=>{resetFilters();filterCards();$('search').focus();});
$('withImages').addEventListener('click',()=>{resetFilters();imagesOnly=true;filterCards();});
$('approvedOnly').addEventListener('click',()=>{resetFilters();$('filter').value='Согласовано';filterCards();});
$('pendingOnly')?.addEventListener('click',()=>{resetFilters();$('filter').value=statuses[0];filterCards();});
$('budgetPicks')?.addEventListener('click',()=>{resetFilters();budgetOnly=true;filterCards();});
$('needsAttention')?.addEventListener('click',()=>{resetFilters();attentionOnly=true;filterCards();});
briefFields.forEach(field=>{
  const input=$(field);if(!input)return;
  input.addEventListener('input',()=>{try{const value=briefInputValue(input);setFieldError(input,'');persistBriefPatch({[field]:value});update();}catch(error){setFieldError(input,error.message);}});
  input.addEventListener('blur',()=>{if(!invalidFields.has(input))refreshBriefInputs();});
});
$('reviewer').addEventListener('input',()=>{$('reviewer').setCustomValidity('');persistReviewer();update();});
$('copy').addEventListener('click',()=>{if(ensureValidInputs())copySummary();});
$('send').addEventListener('click',()=>{
  if(!ensureValidInputs())return;
  if(!reviewedItems().length){$('message').textContent='Сначала выберите решение хотя бы по одному изделию.';return;}
  if(!$('reviewer').value.trim()){$('message').textContent='Укажите имя согласующего перед отправкой.';$('reviewer').setCustomValidity('Укажите имя согласующего.');$('reviewer').focus();$('reviewer').reportValidity();return;}
  $('reviewer').setCustomValidity('');update();const prefilled=getPrefilledUrl();
  if(prefilled&&prefilled.length<=12000){openForm(prefilled,true);$('message').textContent='Откройте форму с заполненными полями, проверьте имя и сводку и нажмите «Отправить». Запись будет сохранена после подтверждения отправки в форме.';return;}
  const copying=copySummary(false,false);openForm(formConfig.url,false);
  const reason=prefilled?'Сводка слишком длинная для автоматического заполнения ссылки. ':'Автоматическое заполнение формы недоступно. ';
  copying.then(copied=>{$('message').textContent=reason+(copied?'Сводка скопирована: откройте форму, вставьте сводку, укажите имя и нажмите «Отправить».':'Скопируйте выделенную сводку вручную, откройте форму, вставьте сводку, укажите имя и нажмите «Отправить».')+' Отправка ещё не выполнена.';});
});
$('export').addEventListener('click',()=>{if(ensureValidInputs())downloadFile(new Blob([JSON.stringify(exportObject(),null,2)],{type:'application/json'}),'medsi-2027-review.json');});
$('csv').addEventListener('click',()=>{if(ensureValidInputs())downloadFile(new Blob([csvContent()],{type:'text/csv;charset=utf-8;'}),'medsi-2027-review.csv');});
$('restore').addEventListener('click',()=>$('restoreFile').click());
$('restoreFile').addEventListener('change',async()=>{
  if(!$('restoreFile').files.length)return;
  try{
    const file=$('restoreFile').files[0];if(file.size>5*1024*1024)throw Error('Файл слишком большой: допустимо до 5 МБ.');
    const data=parseImport(JSON.parse(await file.text()));
    if(!window.confirm('Заменить текущий черновик данными из файла? Решения в других открытых вкладках тоже обновятся.'))return;
    replaceDraft(data);clearAllFieldErrors();refreshBriefInputs(true);cards.forEach((card,i)=>refreshCard(i,true));update();filterCards();draftStatus('Черновик восстановлен и сохранён в браузере.',false);$('message').textContent='Черновик восстановлен.';
  }catch(error){$('message').textContent='Не удалось восстановить черновик: '+error.message;}
  finally{$('restoreFile').value='';}
});
window.addEventListener('storage',event=>{
  if(event.key!==null&&event.key!==key&&event.key!==key+'-reviewer'&&event.key!==baseKey&&!event.key.startsWith(recordPrefix)&&!event.key.startsWith(reviewerPrefix)&&!event.key.startsWith(briefPrefix))return;
  clearTimeout(storageSyncTimer);storageSyncTimer=setTimeout(()=>{const snapshot=readSnapshot();applySnapshot(snapshot);cards.forEach((card,i)=>refreshCard(i,true));update();filterCards();draftStatus(hasPendingChanges()?'Черновик обновлён из другой вкладки. Есть несохранённые изменения: скачайте JSON перед закрытием.':snapshot.warnings.length?snapshot.warnings.join(' '):'Черновик обновлён из другой вкладки.',snapshot.warnings.length>0||hasPendingChanges());},0);
});
window.addEventListener('afterprint',restoreAfterSelectionPrint);
$('printSelection').addEventListener('click',()=>{
  if(!ensureValidInputs())return;const selected=reviewedItems();if(!selected.length){$('message').textContent='Для печати решений сначала примите, отклоните или отправьте на доработку хотя бы одно изделие.';return;}
  update();restoreAfterSelectionPrint();selected.forEach(({i,d,v})=>fillPrintReview(cards.get(i),d,v));document.body.classList.add('printing-selection');
  try{window.print();}catch(error){restoreAfterSelectionPrint();$('message').textContent='Печать недоступна в этом браузере. Сохраните JSON или CSV со сводкой.';}
});
$('print').addEventListener('click',()=>{if(ensureValidInputs()){restoreAfterSelectionPrint();window.print();}});
const dialog=$('zoom');
document.querySelectorAll('[data-zoom]').forEach(link=>link.addEventListener('click',event=>{
  if(typeof dialog.showModal!=='function'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const card=link.closest('.card'),d=card?D[Number(card.dataset.id)]:null,title=d?d[0]:link.dataset.title;
  $('zoom-title').textContent=title;$('zoomImage').src=link.getAttribute('href');$('zoomImage').alt=title;
  $('zoomCaption').textContent=d&&d[2]==='Экспериментальная'?'Концептуальный эскиз. Геометрия и исполнение требуют разработки.':d&&['A04','A05','A06','F04'].includes(d[8])?d[6]:'Дизайн-визуализация. Окончательное исполнение утверждается по образцу.';
  try{dialog.showModal();event.preventDefault();}catch(error){}
}));
$('zoomClose').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
document.addEventListener('focusin',updateDock);document.addEventListener('focusout',()=>setTimeout(updateDock,0));
if(typeof IntersectionObserver==='function'&&$('submit'))new IntersectionObserver(entries=>{submitVisible=entries[0].isIntersecting;updateDock();},{threshold:0}).observe($('submit'));
function openCatalogSection(hash){
  if(hash!=='#ornaments'&&hash!=='#catalog')return;
  resetFilters();
  if(hash==='#ornaments')$('collection').value='Ёлочные игрушки мастерской';
  filterCards();
}
document.querySelectorAll('a[href="#ornaments"], a[href="#catalog"]').forEach(link=>{
  link.addEventListener('click',()=>openCatalogSection(link.hash));
});
window.addEventListener('hashchange',()=>openCatalogSection(location.hash));
openCatalogSection(location.hash);
filterCards();update();
})();
