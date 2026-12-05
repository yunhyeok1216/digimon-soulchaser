import {attributes, stages, statuses, byName, loadData, validateData} from '../public/js/data.js';
import {button, check, download, el, field, number, row, section, select} from '../public/js/dom.js';

const editor=document.querySelector('#editor');
const status=document.querySelector('#status');
const kinds={species:'디지몬',effects:'세트효과',combat:'전투 설정'};
let kind='species', selected='', data;
const options=list=>list.map(value=>[value,value]);
const statusOptions=Object.entries(statuses);
const input=(value,props={})=>el('input',{value:value??'',...props});
const selectNullable=(values,current)=>select([['','확인 대기'],...options(values)],current??'');
const nextId=key=>{
  const prefix=key==='species'?'d':'r';
  let index=1;
  const used=new Set(data[key].map(item=>item.id));
  while (used.has(prefix+String(index).padStart(3,'0'))) index++;
  return prefix+String(index).padStart(3,'0');
};
const base=()=>({id:nextId(kind),name:'',patch:data.combat.version,source:'관리자 입력',status:'pending'});
const blank=()=>kind==='species'
  ? {...base(),aliases:[],attribute:null,stage:null,hits:[1],special:null}
  : {...base(),required:{},targets:null,kind:'percent',value:0,stacking:'settings',issue:null,defaultEnabled:false};

function editFields(fields, layout) {
  const controls={};
  for (const [key,label,value,type,items] of fields) {
    const control=type==='select'?select(items,value??''):type==='number'?number(value)
      :type==='textarea'?el('textarea',{value:value??'',rows:3}):input(value);
    controls[key]=control;
    layout.push(field(label,control));
  }
  return Object.fromEntries(Object.entries(controls).map(([key,control])=>[key,()=>control.value]));
}

function specialEditor(rule,layout) {
  const values=editFields([
    ['count','특수 공격 횟수',rule.specialCount,'number'],
    ['coefficient','특수 피해 계수',rule.specialCoefficient,'number'],
    ['mode','특수 공격 방식',rule.specialMode,'select',[['unknown','확인 대기'],['replace','일반 공격 대체'],['additional','추가 공격']]],
  ],layout);
  return ()=>({specialCount:Number(values.count()),specialCoefficient:values.coefficient()===''?null:Number(values.coefficient()),specialMode:values.mode()});
}

function renderRecord() {
  const current=data[kind].find(item=>item.id===selected);
  const item=current??blank();
  const layout=[];
  const common=editFields([
    ['name','이름',item.name],['patch','패치 버전',item.patch],['source','출처',item.source],
    ['status','검증 상태',item.status,'select',statusOptions],
  ],layout);
  let get;
  if (kind==='species') {
    const attribute=selectNullable(attributes,item.attribute), stage=selectNullable(stages,item.stage);
    const aliases=input(item.aliases.join(', ')),hits=input(item.hits.join(', '));
    let special=Boolean(item.special);
    layout.push(field('속성',attribute),field('성장단계',stage),field('검색 별칭 (쉼표 구분)',aliases),
      field('일반 타격 계수 (쉼표 구분)',hits),
      check('개별 특수 공격 규칙 사용',special,value=>{special=value;}));
    const getSpecial=specialEditor(item.special??{specialCount:0,specialCoefficient:null,specialMode:'unknown'},layout);
    get=()=>({attribute:attribute.value||null,stage:stage.value||null,
      aliases:aliases.value.split(',').map(x=>x.trim()).filter(Boolean),
      hits:hits.value.split(',').filter(x=>x.trim()).map(Number),special:special?getSpecial():null});
  } else {
    const names=[['','선택 없음'],...data.species.slice().sort(byName).map(item=>[item.id,`${item.name} · ${item.id}`])];
    const needs=Array.from({length:5},(_,i)=>{
      const [key,count]=Object.entries(item.required)[i]??['',1];
      return [select(names,key),number(count,{min:1,max:5,step:1})];
    });
    const targets=el('select',{multiple:true,size:8},
      names.slice(1).map(([id,label])=>el('option',{value:id,selected:item.targets?.includes(id)??false},label)));
    let party=item.targets===null, enabled=item.defaultEnabled;
    const extra=editFields([
      ['kind','효과 종류',item.kind,'select',[['percent','데미지 증가율 (%)'],['flat','고정 추가 데미지']]],
      ['value','효과 수치',item.value,'number'],
      ['stacking','중첩 방식',item.stacking,'select',[['settings','개인 설정'],['add','합연산'],['multiply','곱연산']]],
      ['issue','검증 메모',item.issue,'textarea']
    ],layout);
    layout.push(check('파티 전체 적용',party,value=>{party=value;}),check('미검증 효과 기본 적용',enabled,value=>{enabled=value;}),
      field('대상 종류 (복수 선택)',targets),
      needs.map(([key,count],i)=>el('div',{className:'panel stack'},field(`발동 종류 ${i+1}`,key),field('필요 수량',count))));
    get=()=>{
      const required={};
      for (const [key,count] of needs) {
        if (key.value) required[key.value]=(required[key.value]??0)+Number(count.value);
      }
      return {required,targets:party?null:[...targets.selectedOptions].map(o=>o.value),
        kind:extra.kind(),value:Number(extra.value()),stacking:extra.kind()==='flat'?'add':extra.stacking(),
        issue:extra.issue().trim()||null,defaultEnabled:enabled};
    };
  }
  return section(el('h2',{},current?item.id:'새 항목'),
    el('form',{className:'stack',onsubmit:event=>{
      event.preventDefault();
      try {
        const updated={...item,...Object.fromEntries(Object.entries(common).map(([key,read])=>[key,read().trim()])),...get()};
        const next=structuredClone(data);
        next[kind]=current?next[kind].map(row=>row.id===current.id?updated:row):[...next[kind],updated];
        data=validateData(next);selected=item.id;status.textContent='편집 내용을 반영했습니다. JSON을 내보내세요.';render();
      } catch(error) {status.textContent=error.message;}
    }},el('div',{className:'fields'},layout),row(el('button',{className:'primary'},'검증 및 반영'))));
}

function renderCombat() {
  const combat=structuredClone(data.combat);
  const common=[];
  const values=editFields([['version','데이터 버전',combat.version],['criticalBase','기본 크리티컬 배율 (%)',combat.criticalBase,'number'],
    ['delay','공격 후 추정 딜레이 (초)',combat.delay,'number']],common);
  const stageReaders={};
  const panels=stages.map(stage=>{
    const layout=[],rule=combat.stages[stage];
    const read=editFields([['gauge','초당 게이지 (%)',rule.gauge,'number'],['maxActions','120초 최대 공격 횟수',rule.maxActions,'number'],
      ['status','검증 상태',rule.status,'select',statusOptions]],layout);
    const special=specialEditor(rule,layout);
    stageReaders[stage]=()=>({gauge:Number(read.gauge()),maxActions:Number(read.maxActions()),status:read.status(),...special()});
    return section(el('h3',{},stage),el('div',{className:'fields'},layout));
  });
  return el('form',{className:'stack',onsubmit:event=>{
    event.preventDefault();
    try {
      combat.version=values.version().trim();combat.criticalBase=Number(values.criticalBase());combat.delay=Number(values.delay());
      combat.stages=Object.fromEntries(stages.map(stage=>[stage,stageReaders[stage]()]));
      data=validateData({...data,combat});status.textContent='전투 설정을 반영했습니다.';render();
    } catch(error) {status.textContent=error.message;}
  }},section(el('div',{className:'fields'},common),el('p',{},'게이지와 딜레이는 출처를 기록하는 값입니다. 실제 계산에 쓰는 최대 공격 횟수는 단계별로 입력하세요.')),
    el('div',{className:'grid'},panels),row(el('button',{className:'primary'},'검증 및 반영')));
}

function render() {
  const chooser=select(Object.entries(kinds),kind,value=>{kind=value;selected='';render();});
  const record=kind==='combat'?null:select([['','새 항목'],...data[kind].slice().sort(byName).map(item=>[item.id,`${item.name} · ${item.id}`])],
    selected,value=>{selected=value;render();});
  const importFile=el('input',{type:'file',accept:'.json,application/json',onchange:async event=>{
    const file=event.target.files[0];
    if (!file) return;
    try {
      data=validateData({...data,[kind]:JSON.parse(await file.text())});selected='';
      status.textContent='JSON을 검증하고 불러왔습니다.';render();
    } catch(error) {status.textContent=error.message;}
  }});
  editor.replaceChildren(section(el('div',{className:'fields'},field('데이터 종류',chooser),record?field('편집할 항목',record):null,
    field('선택한 종류의 JSON 불러오기',importFile)),
  row(button('선택한 JSON 내보내기',()=>download(`${kind}.json`,data[kind])),button('전체 데이터 검사',()=>{
    try {validateData(data);status.textContent=`검사 완료 · 디지몬 ${data.species.length}종 · 세트효과 ${data.effects.length}개`;}
    catch(error) {status.textContent=error.message;}
  }))),kind==='combat'?renderCombat():renderRecord());
}

try {data=await loadData();render();} catch(error) {editor.textContent=error.message;}
