#!/usr/bin/env node
'use strict';
// Executes the actual catalog functions in isolated VM tabs. No production logic is copied.
// Usage: node verify-logic.cjs [path/to/index.html]
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'catalog-app.js'),'utf8');
const candidates=[process.argv[2],path.resolve(__dirname,'../medsi-2027/index.html'),path.resolve(__dirname,'../index.html')].filter(Boolean);
const htmlPath=candidates.find(candidate=>fs.existsSync(candidate));
assert.ok(htmlPath,'Provide the generated index.html as the first argument.');
const html=fs.readFileSync(htmlPath,'utf8');
function jsonScript(id,fallback){const match=html.match(new RegExp('<script id="'+id+'" type="application/json">([\\s\\S]*?)</script>'));return match?JSON.parse(match[1]):fallback;}
const products=jsonScript('catalog-data',null),metadata=jsonScript('product-meta',{}),formConfig=jsonScript('form-config',{});
assert.ok(Array.isArray(products));
let passed=0;
function check(name,run){run();passed++;console.log('PASS '+name);}
function storage(){return {values:new Map(),beforeSet:null,failSet:null,getItem(key){return this.values.has(key)?this.values.get(key):null;},setItem(key,value){if(this.failSet?.(key))throw Error('QuotaExceededError');if(this.beforeSet){const hook=this.beforeSet;this.beforeSet=null;hook(key,value);}this.values.set(key,String(value));}};}
function node(){return {value:'',textContent:'',style:{},dataset:{},attributes:{},classList:{toggle(){}},setAttribute(name,value){this.attributes[name]=String(value);},getAttribute(name){return this.attributes[name]??null;},removeAttribute(name){delete this.attributes[name];}};}
const plain=value=>JSON.parse(JSON.stringify(value));
function tab(shared){
  const nodes={'catalog-data':{textContent:JSON.stringify(products)},'product-meta':{textContent:JSON.stringify(metadata)},'form-config':{textContent:JSON.stringify(formConfig)},reviewer:Object.assign(node(),{value:'Денис'})};
  const context={URL,URLSearchParams,console,localStorage:shared,document:{activeElement:null,getElementById:id=>nodes[id]||(nodes[id]=node()),querySelectorAll:()=>products.map((product,index)=>({dataset:{id:String(index)}}))}};
  const injected=source.replace('/* Initialize catalog. */',`globalThis.catalogAudit={
    normalize,assertState,calculateLine,seriesCost,sampleCost,amount,effective,effectiveSample,
    summarizeBudget,budgetText,quantityText,totalQuantityText,lineTotalText,planText,
    parseImport,replaceDraft,persistPatch,persistReviewer,readSnapshot,inputValue,csvCell,csvContent,
    exportObject,validPrice,validQuantity,money,
    emptyBrief,assertBrief,validDeadline,briefInputValue,briefLines,limitSummary,renderBudgetLimit,
    persistBriefPatch,attentionIssues,attentionItems,ensureValidInputs,
    load(){applySnapshot(readSnapshot());},
    state(){return JSON.parse(JSON.stringify(S));},
    value(i){return JSON.parse(JSON.stringify(val(i)));},
    reviewer(value){$('reviewer').value=value;},
    pending(){return unsavedPatches.size;},
    brief(){return JSON.parse(JSON.stringify(B));},
    pendingBrief(){return pendingBrief.size;},
    ui(id){return $(id);},
    fieldError(input,message){const render=update;update=()=>{};try{setFieldError(input,message);}finally{update=render;}},
    draftStatus(){return $('draftStatus').textContent;}
  };return;\n/* Initialize catalog. */`);
  assert.notEqual(injected,source,'The initialization marker must exist.');
  vm.createContext(context);vm.runInContext(injected,context,{filename:'catalog-app.js'});context.catalogAudit.load();return context.catalogAudit;
}
const key='medsi2027-v1',baseKey=key+'-v4-base';
const f01=products.findIndex(d=>d[8]==='F01'),f02=products.findIndex(d=>d[8]==='F02'),md01=products.findIndex(d=>d[8]==='MD-01'),setId=products.findIndex(d=>d[8]==='MD-16');
const oldItem=(i,patch={})=>Object.assign({id:i+1,sku:products[i][8],name:products[i][0],status:'Согласовано',price:products[i][4],qty:100,samples:0,note:'',manual:false},patch);
check('41 stable, unique SKUs and complete baseline prices',()=>{
  assert.equal(products.length,41);assert.equal(new Set(products.map(d=>d[8])).size,41);
  assert.deepEqual(products.slice(37).map(d=>d[8]),['F04','F05','P03','E03']);
  assert.equal(Object.values(metadata).filter(m=>m.workshop).length,8);
  assert.equal(f01,20);assert.equal(products[36][8],'A08');
  for(const d of products)if(d[9])assert.equal(d[9][2],d[4]);
});
check('published tiers and sample totals stay exact',()=>{
  const app=tab(storage());
  for(const d of products.filter(d=>d[9]))for(const [q,column] of [[25,1],[100,2],[300,3]]){
    const state=app.normalize({qty:q,samples:2},d);assert.equal(app.effective(d,state),d[9][column]);assert.equal(app.amount(d,state),q*d[9][column]+2*d[9][0]);
  }
  const d=products[f01];assert.equal(app.amount(d,app.normalize({qty:25,samples:2},d)),4855);assert.equal(app.effective(d,app.normalize({qty:26},d)),null);
});
check('kopecks use integer arithmetic; unknown samples keep the series subtotal',()=>{
  const app=tab(storage()),d=products[md01];
  const exact=app.normalize({qty:3,price:0.1,manual:true,samples:2,samplePrice:0.2,sampleManual:true},d);
  assert.equal(app.calculateLine(d,exact).knownCents,70);assert.equal(app.amount(d,exact),0.7);
  const unpriced=app.normalize({status:'Согласовано',qty:100,samples:1},d),line=app.calculateLine(d,unpriced);
  assert.equal(line.knownCents,1300000);assert.equal(line.total,null);assert.equal(line.samples.unknown,true);
  const budget=app.summarizeBudget({[md01]:unpriced});assert.equal(budget.knownCents,1300000);assert.equal(budget.missing,1);
  assert.match(app.budgetText(budget),/13\s?000/);
  const priced=app.normalize(Object.assign({},unpriced,{samplePrice:25.75,sampleManual:true}),d);assert.equal(app.amount(d,priced),13025.75);
});
check('sets keep their unit in quantities, totals, and design-only decisions',()=>{
  const app=tab(storage()),d=products[setId];
  assert.equal(app.quantityText(1,d),'1 набор');assert.equal(app.quantityText(2,d),'2 набора');assert.equal(app.quantityText(5,d),'5 наборов');assert.equal(app.quantityText(21,d),'21 набор');
  const items={[f01]:app.normalize({status:'Согласовано',qty:25},products[f01]),[setId]:app.normalize({status:'Согласовано',qty:1,manual:true,price:590},d)};
  assert.equal(app.totalQuantityText(app.summarizeBudget(items)),'25 шт. · 1 набор');
  assert.equal(app.planText(d,app.normalize({status:'Согласовано',qty:0,samples:0},d)),'Только дизайн · тираж не задан');
});
check('v3 JSON remains compatible; v5 roundtrip preserves manual sample prices',()=>{
  const app=tab(storage());
  const restored=app.parseImport({version:3,reviewer:'Денис',items:[oldItem(f01,{qty:25,samples:2})]});
  assert.equal(app.amount(products[f01],restored.items[f01]),4855);assert.equal(restored.items[f01].sampleManual,false);assert.equal(restored.items[f02].status,'На рассмотрении');
  app.replaceDraft(restored);app.persistPatch(f01,{samplePrice:900.25,sampleManual:true,price:120.5,manual:true});
  const exported=app.exportObject(),roundtrip=app.parseImport(exported);assert.equal(exported.version,5);assert.equal(app.amount(products[f01],roundtrip.items[f01]),4813);assert.equal(roundtrip.items[f01].note,'');
});
check('invalid imported financial fields are rejected rather than coerced',()=>{
  const app=tab(storage());
  for(const patch of [{samples:-1},{samples:1.2},{qty:-1},{qty:1.5},{qty:'100'},{manual:'false'},{sampleManual:'true'},{price:0.123},{price:Number.MAX_VALUE},{samplePrice:NaN},{sampleManual:true,samplePrice:null}]){
    assert.throws(()=>app.parseImport({version:3,items:[oldItem(f01,patch)]}),JSON.stringify(patch));
  }
  assert.throws(()=>app.parseImport({version:3,items:[oldItem(f01),oldItem(f01)]}));
  assert.throws(()=>app.parseImport({version:3,items:[oldItem(f01,{sku:'F02'})]}));
  assert.throws(()=>app.parseImport({version:6,items:[oldItem(f01)]}));
  assert.throws(()=>app.parseImport({reviewer:[],items:[oldItem(f01)]}));
});
check('input validation rejects empty quantities, fractions, negatives, and overflow',()=>{
  const app=tab(storage()),input=(field,value)=>({dataset:{f:field},type:'number',value,validity:{badInput:false}});
  for(const value of ['', '-1','1.5','Infinity','9007199254740992'])assert.throws(()=>app.inputValue(input('qty',value)));
  assert.equal(app.inputValue(input('qty','0')),0);assert.equal(app.inputValue(input('price','')),null);assert.equal(app.inputValue(input('price','120.50')),120.5);
  assert.throws(()=>app.inputValue(input('price','1.001')));assert.equal(app.validPrice(Number.MAX_VALUE),false);
  assert.throws(()=>app.assertState({qty:Number.MAX_SAFE_INTEGER,price:1,manual:true},products[f01],false));
});
check('legacy numeric drafts migrate without rewriting the product IDs',()=>{
  const shared=storage();shared.setItem(key,JSON.stringify({[f01]:{status:'Согласовано',qty:25,price:135,note:'Прежний комментарий'},[f02]:{status:'На доработку',qty:100,price:130,manual:false}}));
  const app=tab(shared);assert.equal(app.value(f01).manual,true);assert.equal(app.value(f01).note,'Прежний комментарий');
  app.persistPatch(f01,{samples:2});const reload=tab(shared);assert.equal(reload.value(f01).note,'Прежний комментарий');assert.equal(reload.value(f02).status,'На доработку');
  const projection=JSON.parse(shared.getItem(key));assert.equal(projection[f01].samples,2);assert.equal(projection[f02].qty,100);
});
check('two stale tabs retain edits to different SKUs',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);a.persistPatch(f01,{status:'Согласовано'});b.persistPatch(f02,{status:'На доработку'});
  const result=tab(shared);assert.equal(result.value(f01).status,'Согласовано');assert.equal(result.value(f02).status,'На доработку');
});
check('two tabs merge different fields of the same SKU, including a real write interleaving',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);
  a.persistPatch(f01,{note:'Согласован цвет'});b.persistPatch(f01,{qty:25});
  let result=tab(shared);assert.equal(result.value(f01).note,'Согласован цвет');assert.equal(result.value(f01).qty,25);
  shared.beforeSet=(name)=>{assert.match(name,/:field:note$/);b.persistPatch(f01,{qty:300});};
  a.persistPatch(f01,{note:'Комментарий из вкладки A'});
  result=tab(shared);assert.equal(result.value(f01).qty,300);assert.equal(result.value(f01).note,'Комментарий из вкладки A');
  b.persistPatch(f01,{note:'Последняя правка'});assert.equal(tab(shared).value(f01).note,'Последняя правка');
});
check('price and manual/auto flags are one atomic field group',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);
  a.persistPatch(f01,{price:120.5,manual:true});b.persistPatch(f01,{qty:25});
  const state=tab(shared).value(f01);assert.equal(state.manual,true);assert.equal(state.price,120.5);assert.equal(state.qty,25);
  b.persistPatch(f01,{manual:false});const auto=tab(shared).value(f01);assert.equal(auto.manual,false);assert.equal(b.effective(products[f01],auto),135);
});
check('replacement import is atomic and old-generation decisions do not reappear',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);a.persistPatch(f02,{status:'Отклонено',note:'Старый черновик'});
  const imported=b.parseImport({version:3,items:[oldItem(f01,{qty:300})]});b.replaceDraft(imported);
  let result=tab(shared);assert.equal(result.value(f02).status,'На рассмотрении');assert.equal(result.value(f02).note,'');assert.equal(result.value(f01).qty,300);
  a.persistPatch(f01,{note:'После импорта'});result=tab(shared);assert.equal(result.value(f01).qty,300);assert.equal(result.value(f01).note,'После импорта');
  const before=shared.getItem(baseKey),state=JSON.stringify(b.state());shared.failSet=name=>name===baseKey;
  assert.throws(()=>b.replaceDraft(b.parseImport({version:3,items:[oldItem(f02)]})));
  assert.equal(shared.getItem(baseKey),before);assert.equal(JSON.stringify(b.state()),state);
});
check('an import interleaved with a pending write retries against the new generation',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);
  shared.beforeSet=name=>{assert.match(name,/:field:note$/);b.replaceDraft(b.parseImport({version:3,items:[oldItem(f01,{qty:25}),oldItem(f02,{status:'На доработку'})]}));};
  a.persistPatch(f01,{note:'Правка во время импорта'});
  const result=tab(shared);assert.equal(result.value(f01).qty,25);assert.equal(result.value(f01).note,'Правка во время импорта');assert.equal(result.value(f02).status,'На доработку');
});
check('storage failure keeps the working draft and retries all unsaved fields',()=>{
  const shared=storage(),app=tab(shared);shared.failSet=name=>name.includes(':field:');
  assert.equal(app.persistPatch(f01,{note:'Не потерять'}),false);assert.equal(app.value(f01).note,'Не потерять');assert.equal(app.pending(),1);assert.match(app.draftStatus(),/только на этой странице/);
  shared.failSet=null;assert.equal(app.persistPatch(f02,{status:'Согласовано'}),true);assert.equal(app.pending(),0);
  const restored=tab(shared);assert.equal(restored.value(f01).note,'Не потерять');assert.equal(restored.value(f02).status,'Согласовано');
});
check('damaged legacy JSON stays available and generates a visible warning',()=>{
  const shared=storage();shared.setItem(key,'null');const app=tab(shared);assert.ok(app.readSnapshot().warnings.length>0);app.persistPatch(f01,{status:'Согласовано'});assert.equal(shared.getItem(key),'null');assert.equal(tab(shared).value(f01).status,'Согласовано');
});
check('CSV preserves units, kopecks, approval contribution, and formula safety',()=>{
  const app=tab(storage());app.persistPatch(setId,{status:'Согласовано',price:590.25,manual:true,qty:2,note:'=HYPERLINK("bad")'});const csv=app.csvContent();
  assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/"набор"/);assert.match(csv,/"590,25"/);assert.match(csv,/"1180,5[0]?"/);assert.match(csv,/В бюджете согласованных/);assert.match(csv,/ИТОГО СОГЛАСОВАНО/);
  assert.equal(app.csvCell('=SUM(A1)'), '"\'=SUM(A1)"');assert.equal(app.csvCell('\tcmd'),'"\'\tcmd"');assert.equal(app.csvCell('ordinary'),'"ordinary"');
});
check('v3/v4 migration supplies an empty brief and keeps all 41 product identities',()=>{
  const shared=storage(),app=tab(shared),empty={budgetLimit:null,deadline:'',projectNote:''};
  for(const version of [3,4]){
    const restored=app.parseImport({version,brief:{budgetLimit:777},items:[oldItem(f01,{qty:25})]});
    assert.deepEqual(plain(restored.brief),empty);assert.equal(Object.keys(restored.items).length,41);assert.equal(restored.items[f01].qty,25);
  }
  shared.setItem(baseKey,JSON.stringify({version:4,generation:'previous-v4',reviewer:'Денис',items:{[f01]:oldItem(f01)}}));
  assert.deepEqual(plain(tab(shared).brief()),empty);
});
check('v5 brief roundtrip preserves nullable budget, real dates, multiline notes, and kopecks',()=>{
  const shared=storage(),app=tab(shared);
  app.persistBriefPatch({budgetLimit:12345.67,deadline:'2028-02-29',projectNote:'Бирюзовый цвет\nУпаковка с карточкой'});
  const exported=app.exportObject();assert.equal(exported.version,5);assert.deepEqual(plain(exported.brief),{budgetLimit:12345.67,deadline:'2028-02-29',projectNote:'Бирюзовый цвет\nУпаковка с карточкой'});
  const restored=app.parseImport(exported);app.replaceDraft(restored);assert.deepEqual(plain(tab(shared).brief()),plain(exported.brief));
  app.persistBriefPatch({budgetLimit:null,deadline:'',projectNote:''});assert.deepEqual(plain(tab(shared).brief()),{budgetLimit:null,deadline:'',projectNote:''});
});
check('invalid v5 brief imports leave the existing product draft and brief intact',()=>{
  const shared=storage(),app=tab(shared);app.persistPatch(f01,{status:'Согласовано',note:'Сохранённое решение'});app.persistBriefPatch({budgetLimit:25000,deadline:'2027-12-10',projectNote:'Сохранённые пожелания'});
  const before=JSON.stringify(app.exportObject()),storageBefore=JSON.stringify(Array.from(shared.values));
  const invalid=[null,[],{budgetLimit:'25000'},{budgetLimit:-1},{budgetLimit:0.001},{budgetLimit:Number.MAX_VALUE},{budgetLimit:NaN},{deadline:'2027-02-29'},{deadline:'2027-13-01'},{deadline:'2027-2-01'},{deadline:null},{projectNote:23},{projectNote:'x'.repeat(3001)},{unexpected:true}];
  for(const brief of invalid)assert.throws(()=>app.replaceDraft(app.parseImport({version:5,brief,items:[oldItem(f02)]})),JSON.stringify(brief));
  assert.throws(()=>app.replaceDraft(app.parseImport({version:5,items:[oldItem(f02)]})));
  const after=app.exportObject(),old=JSON.parse(before);delete old.date;delete after.date;assert.deepEqual(plain(after),old);assert.equal(JSON.stringify(Array.from(shared.values)),storageBefore);
});
check('blank request controls stay optional and strict validation accepts a leap-day deadline',()=>{
  const app=tab(storage()),input=(id,value,badInput=false)=>({id,value,validity:{badInput}});
  assert.equal(app.briefInputValue(input('budgetLimit','')),null);assert.equal(app.briefInputValue(input('budgetLimit','0')),0);assert.equal(app.briefInputValue(input('budgetLimit','100.50')),100.5);
  assert.equal(app.briefInputValue(input('deadline','')),'');assert.equal(app.briefInputValue(input('deadline','2028-02-29')),'2028-02-29');
  assert.equal(app.briefInputValue(input('projectNote','')),'');assert.equal(app.briefInputValue(input('projectNote','a'.repeat(3000))).length,3000);
  for(const entry of [input('budgetLimit','-1'),input('budgetLimit','1.001'),input('deadline','2027-02-29'),input('deadline','',true),input('projectNote','a'.repeat(3001))])assert.throws(()=>app.briefInputValue(entry));
});
check('two stale tabs retain independent brief edits, including interleaved writes',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);
  a.persistBriefPatch({budgetLimit:50000});b.persistBriefPatch({deadline:'2027-12-10'});
  shared.beforeSet=name=>{assert.match(name,/-v5-brief:.*:projectNote$/);b.persistBriefPatch({budgetLimit:65000.5});};
  a.persistBriefPatch({projectNote:'Комментарий из вкладки A'});
  const result=tab(shared).brief();assert.deepEqual(plain(result),{budgetLimit:65000.5,deadline:'2027-12-10',projectNote:'Комментарий из вкладки A'});
  b.persistBriefPatch({projectNote:'Последнее пожелание'});assert.equal(tab(shared).brief().projectNote,'Последнее пожелание');
});
check('brief import changes generation atomically and stale field records do not reappear',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);a.persistBriefPatch({budgetLimit:10000,deadline:'2027-12-10',projectNote:'Прежний запрос'});
  const replacement=b.parseImport({version:5,brief:{budgetLimit:40000,projectNote:'Новый запрос'},items:[oldItem(f01,{qty:25})]});b.replaceDraft(replacement);
  let result=tab(shared);assert.deepEqual(plain(result.brief()),{budgetLimit:40000,deadline:'',projectNote:'Новый запрос'});
  a.persistBriefPatch({deadline:'2027-12-20'});result=tab(shared);assert.deepEqual(plain(result.brief()),{budgetLimit:40000,deadline:'2027-12-20',projectNote:'Новый запрос'});
  const before=JSON.stringify(result.exportObject()),base=shared.getItem(baseKey);shared.failSet=name=>name===baseKey;
  assert.throws(()=>result.replaceDraft(result.parseImport({version:5,brief:{budgetLimit:0},items:[oldItem(f02)]})));
  const after=result.exportObject(),previous=JSON.parse(before);delete after.date;delete previous.date;assert.deepEqual(plain(after),previous);assert.equal(shared.getItem(baseKey),base);
});
check('a brief edit interleaved with an import retries against the new generation',()=>{
  const shared=storage(),a=tab(shared),b=tab(shared);
  shared.beforeSet=name=>{assert.match(name,/-v5-brief:.*:projectNote$/);b.replaceDraft(b.parseImport({version:5,brief:{budgetLimit:25000,deadline:'2027-12-12'},items:[oldItem(f01,{qty:25})]}));};
  a.persistBriefPatch({projectNote:'Пожелание во время импорта'});
  const result=tab(shared);assert.deepEqual(plain(result.brief()),{budgetLimit:25000,deadline:'2027-12-12',projectNote:'Пожелание во время импорта'});assert.equal(result.value(f01).qty,25);
});
check('unsaved brief changes survive quota failures and retry during another catalog edit',()=>{
  const shared=storage(),app=tab(shared);shared.failSet=name=>name.includes('-v5-brief:');
  assert.equal(app.persistBriefPatch({budgetLimit:15000,projectNote:'Не потерять пожелание'}),false);assert.equal(app.pendingBrief(),2);assert.equal(app.brief().projectNote,'Не потерять пожелание');assert.match(app.draftStatus(),/только на этой странице/);
  shared.failSet=null;app.persistPatch(f01,{status:'Согласовано'});assert.equal(app.pendingBrief(),0);
  const reload=tab(shared);assert.equal(reload.brief().budgetLimit,15000);assert.equal(reload.brief().projectNote,'Не потерять пожелание');assert.equal(reload.value(f01).status,'Согласовано');
});
check('budget limits distinguish exact remainder, known partial cost, excess, and zero',()=>{
  const app=tab(storage()),request=limit=>({budgetLimit:limit,deadline:'',projectNote:''}),budget=(knownCents,missing=0)=>({knownCents,missing,overflow:false});
  let result=app.limitSummary(budget(10000),request(150));assert.equal(result.state,'within');assert.equal(result.remainingCents,5000);assert.match(result.text,/Остаток бюджета/);
  result=app.limitSummary(budget(15100),request(150));assert.equal(result.state,'over');assert.equal(result.overCents,100);assert.equal(result.percent,100);
  result=app.limitSummary(budget(1300000,1),request(15000));assert.equal(result.state,'partial');assert.equal(result.remainingCents,null);assert.match(result.text,/Известная часть/);assert.match(result.text,/остаток пока не рассчитан/);
  result=app.limitSummary(budget(1600000,1),request(15000));assert.equal(result.state,'over');assert.equal(result.remainingCents,null);assert.equal(result.overCents,100000);assert.match(result.text,/Известная часть уже превышает/);
  for(const [known,missing] of [[0,0],[0,1],[100,0],[100,1]]){result=app.limitSummary(budget(known,missing),request(0));assert.ok(Number.isFinite(result.percent));assert.ok(result.percent>=0&&result.percent<=100);}
  assert.equal(app.limitSummary(budget(0),request(null)).percent,null);
  result=app.limitSummary(budget(Number.MAX_SAFE_INTEGER+1),request(15000));assert.equal(result.state,'partial');assert.equal(result.remainingCents,null);assert.equal(result.percent,0);
});
check('budget meter never emits NaN or out-of-range percentages and hides without a limit',()=>{
  const app=tab(storage()),budget={knownCents:1000000,missing:0,overflow:false};
  app.renderBudgetLimit(budget);assert.equal(app.ui('budgetMeter').hidden,true);assert.equal(app.ui('budgetStatus').hidden,true);
  app.persistBriefPatch({budgetLimit:0});app.renderBudgetLimit(budget);assert.equal(app.ui('budgetMeter').hidden,false);assert.equal(app.ui('budgetStatus').hidden,false);assert.equal(app.ui('budgetMeterFill').style.width,'100%');assert.equal(app.ui('budgetMeter').dataset.state,'over');assert.equal(app.ui('budgetMeter').attributes['aria-valuenow'],'100');
  app.persistBriefPatch({budgetLimit:20000});app.renderBudgetLimit(Object.assign({},budget,{missing:1}));assert.equal(app.ui('budgetStatus').dataset.state,'partial');assert.equal(app.ui('budgetMeterFill').style.width,'50%');assert.match(app.ui('budgetMeter').attributes['aria-valuetext'],/Известная часть/);
  app.persistBriefPatch({budgetLimit:null});app.renderBudgetLimit(budget);assert.equal(app.ui('budgetStatus').hidden,true);assert.equal(app.ui('budgetMeter').hidden,true);
});
check('brief validation preserves help descriptions and only adds or removes its own error token',()=>{
  const app=tab(storage());
  for(const [id,help] of [['budgetLimit','budgetHelp sharedHelp'],['deadline','deadlineHelp']]){
    const input=app.ui(id);input.id=id;input.closest=()=>null;input.setCustomValidity=message=>{input.validationMessage=message;};input.setAttribute('aria-describedby',help);
    app.fieldError(input,'');assert.equal(input.getAttribute('aria-describedby'),help);
    app.fieldError(input,'Проверьте значение');assert.equal(input.getAttribute('aria-describedby'),help+' field-error-brief-'+id);
    app.fieldError(input,'Повторная проверка');assert.equal(input.getAttribute('aria-describedby'),help+' field-error-brief-'+id);
    app.fieldError(input,'');assert.equal(input.getAttribute('aria-describedby'),help);assert.equal(input.getAttribute('aria-invalid'),'false');
  }
  assert.equal(app.ensureValidInputs(),true);
});
check('review checks identify the correct target fields and remain nonblocking',()=>{
  const app=tab(storage());app.persistPatch(md01,{status:'Согласовано',qty:100,samples:1});app.persistPatch(f01,{status:'Согласовано',qty:0,samples:0});app.persistPatch(f02,{status:'На доработку',note:'  '});
  const checks=app.attentionItems(app.state());assert.equal(checks.length,3);
  assert.equal(checks.find(item=>item.i===md01).issues[0].field,'samplePrice');assert.equal(checks.find(item=>item.i===f01).issues[0].field,'qty');assert.equal(checks.find(item=>item.i===f02).issues[0].field,'note');assert.equal(app.ensureValidInputs(),true);
  app.persistPatch(md01,{samplePrice:100,sampleManual:true});app.persistPatch(f01,{qty:25});app.persistPatch(f02,{note:'Изменить цвет'});assert.equal(app.attentionItems(app.state()).length,0);
  app.persistPatch(f01,{status:'Отклонено',qty:26});assert.equal(app.attentionItems(app.state()).length,0);
});
check('request parameters appear in text/CSV only when present and preserve formula safety',()=>{
  const app=tab(storage());assert.equal(app.briefLines(app.brief()).length,0);assert.doesNotMatch(app.csvContent(),/ОБЩИЙ ЛИМИТ БЮДЖЕТА|ЖЕЛАЕМАЯ ДАТА ГОТОВНОСТИ|ОБЩИЕ ПОЖЕЛАНИЯ/);
  app.persistBriefPatch({budgetLimit:0,deadline:'2027-12-10',projectNote:'=2+2\nУпаковка'});const csv=app.csvContent(),lines=app.briefLines(app.brief(),app.summarizeBudget(app.state()));
  assert.match(csv,/ОБЩИЙ ЛИМИТ БЮДЖЕТА/);assert.match(csv,/2027-12-10/);assert.match(csv,/"'=2\+2\nУпаковка"/);assert.ok(lines.some(line=>line.includes('10.12.2027')));assert.ok(lines.some(line=>line.includes('Общий лимит бюджета: 0')));
});
console.log('\n'+passed+' logic groups passed against '+path.relative(process.cwd(),htmlPath));
