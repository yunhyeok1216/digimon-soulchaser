import {attributes,byName,loadData,statuses,integer,numeric} from './data.js';
import {calculate,calculateRange,compare,effectContributions,evaluateRules,resolveTeam,scenarios,simulate} from './engine.js';
import {backup,importBackup,loadState,newMon,normalizeSlots,persist,preservePreviousDeck,restore,uid,validateState} from './storage.js';
import {button,check,download,el,field,hero,n,number,row,section,select} from './dom.js';

const view=document.querySelector('#view');
const notice=document.querySelector('#notice');
let data,state,timer;
let presetSelection='';
let backupCandidate;
let ruleQuery='';
const openSavedEffects=new Set();
let inventoryQuery='';

function announce(message) {
  notice.textContent=message;
  notice.hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>{notice.hidden=true;},5000);
}

function apply(edit, rerender=true) {
  const next=structuredClone(state);
  try {
    edit(next);
    validateState(next,data);
    persist(next);
    state=next;
    if (rerender) render();
    return true;
  } catch(error) {
    announce(error.message);
    return false;
  }
}

const settings=(key,value,rerender)=>apply(draft=>{draft.settings[key]=value;},rerender);
const meta=mon=>data.species.find(item=>item.id===mon.speciesId);
const nameOf=mon=>meta(mon)?.name??mon.legacyName??mon.speciesId;
const labelOf=mon=>mon.alias ? `${nameOf(mon)} · ${mon.alias}` : nameOf(mon);
const sortedInventory=()=>state.inventory.slice().sort((a,b)=>labelOf(a).localeCompare(labelOf(b),'ko'));
const searchMatch=(query,terms)=>terms.some(term=>term?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
function saveDeck() {
  const name=prompt('저장할 덱 이름')?.trim();
  if (!name) return;
  const id=uid();
  if (apply(d=>{d.decks.presets.push({id,name,slots:[...d.decks.a]});},false)) {
    presetSelection=id;
    render();
    announce('덱 보관함에 저장했습니다.');
  }
}

function appliedEffects(effects,open,onToggle) {
  return el('details',{open},
    el('summary',{onclick:event=>{
      event.preventDefault();
      const details=event.currentTarget.parentElement;
      details.open=!details.open;
      onToggle(details.open);
    }},`적용된 배치효과 ${effects.length}개`),
    effects.length ? el('ul',{},effects.slice().sort(byName).map(effect=>el('li',{},effect.name)))
      : el('p',{},'발동 조건을 충족한 배치효과가 없습니다.'));
}

function deckLibrary() {
  const records=new Map(state.inventory.map(mon=>[mon.id,mon]));
  const presets=state.decks.presets.slice().sort(byName);
  const species=new Map(data.species.map(item=>[item.id,item]));
  const effects=[...data.effects,...state.settings.legacyEffects];
  return [hero('덱 보관함',`저장한 덱 ${presets.length}개`),el('div',{className:'stack'},
    section(row(button('현재 덱 새로 저장',saveDeck,{className:'primary'}),el('a',{href:'#raid',className:'chip'},'현재 덱 편성'))),
    ...presets.map(preset=>section(
      el('div',{className:'row between'},el('h2',{},preset.name),preset.id===presetSelection?el('span',{className:'chip'},'작업 중'):null),
      el('p',{},preset.slots.filter(Boolean).map(id=>labelOf(records.get(id))).join(' · ')||'빈 덱'),
      appliedEffects(evaluateRules(resolveTeam(preset.slots,state.inventory),effects,state.settings,species)
        .filter(effect=>effect.active),openSavedEffects.has(preset.id),open=>{
          if(open) openSavedEffects.add(preset.id);
          else openSavedEffects.delete(preset.id);
        }),
      row(button('불러오기',()=>{
        if(apply(d=>{d.decks.a=[...preset.slots];},false)){presetSelection=preset.id;location.hash='raid';}
      }),button('이름 변경',()=>{
        const name=prompt('덱 이름',preset.name)?.trim();
        if(name) apply(d=>{d.decks.presets.find(p=>p.id===preset.id).name=name;});
      }),button('현재 편성으로 덮어쓰기',()=>{
        if(confirm(`“${preset.name}”을 현재 편성으로 저장할까요?`)){
          presetSelection=preset.id;
          apply(d=>{d.decks.presets.find(p=>p.id===preset.id).slots=[...d.decks.a];});
        }
      }),button('삭제',()=>{
        if(confirm(`“${preset.name}”을 덱 보관함에서 삭제할까요?`)){
          if(presetSelection===preset.id)presetSelection='';
          apply(d=>{d.decks.presets=d.decks.presets.filter(p=>p.id!==preset.id);});
        }
      })))),presets.length?null:section(el('p',{},'저장한 덱이 없습니다.')))];
}

function deck() {
  const slots=state.decks.a;
  const inventory=sortedInventory();
  const selected=state.decks.presets.find(p=>p.id===presetSelection);
  return section(el('h2',{},selected?`현재 덱 · ${selected.name}`:'현재 덱'),
    el('small',{},'슬롯 변경 즉시 배치효과가 반영됩니다. 덱 저장은 이름을 붙여 다시 불러올 때 사용합니다.'),
    el('ol',{className:'slots'},slots.map((id,index)=>el('li',{},el('span',{className:'slot-number'},index+1),
      select([['','비어 있음'],...inventory.filter(mon=>mon.id===id || !slots.includes(mon.id))
        .map(mon=>[mon.id,`${labelOf(mon)} · 공격 ${n(mon.atk)}`])],id??'',value=>apply(draft=>{
        draft.decks.a[index]=value||null;
        draft.decks.a=normalizeSlots(draft.decks.a);
      }),{'aria-label':`덱 슬롯 ${index+1}`})))),
    row(button('현재 덱 새로 저장',saveDeck,{className:'primary'}),
      selected?button('저장한 덱 업데이트',()=>{
        if(confirm(`“${selected.name}”을 현재 편성으로 저장할까요?`))
          apply(d=>{d.decks.presets.find(p=>p.id===selected.id).slots=[...d.decks.a];});
      }):null, el('a',{href:'#decks',className:'chip'},'덱 보관함 열기')));
}

function fullEffects(result) {
  return el('details',{open:true},el('summary',{},'전체 효과 적용'),
    result.active.length ? el('ul',{className:'effect-list'},result.active.slice().sort(byName).map(effect=>{
      const recipients=result.rows.filter(row=>row.appliedEffects.includes(effect));
      const scope=effect.targets===null ? '파티 전체' : recipients.map(row=>labelOf(row.mon)).join(', ');
      return el('li',{},el('span',{},effect.name),
        el('small',{},`적용 대상 · ${scope || '현재 편성에 적용 대상 없음'}`));
    })) : el('p',{},'발동한 배치효과가 없습니다.'));
}

function rangeLine(minimum,maximum) {
  return minimum===null || maximum===null ? null
    : el('small',{className:'result-range'},`최소 ${n(minimum)} ~ 최대 ${n(maximum)}`);
}

function attackTable({expected:result,minimum,maximum}) {
  if (!result.rows.length) return el('p',{},'보관함에 등록한 디지몬을 이 덱에 편성하세요.');
  return el('div',{className:'scroll',tabIndex:0,'aria-label':'공격 지표 표'},el('table',{},
    el('thead',{},el('tr',{},['디지몬','공격력 기대값','120초 공격 지표 기대값','덱 기여도']
      .map(label=>el('th',{scope:'col'},label)))),
    el('tbody',{},result.rows.map((r,i)=>el('tr',{},el('th',{scope:'row'},labelOf(r.mon)),
      el('td',{},el('span',{className:'expected-value'},n(r.attack)),rangeLine(minimum.rows[i].attack,maximum.rows[i].attack)),
      el('td',{},el('span',{className:'expected-value'},n(r.index)),rangeLine(minimum.rows[i].index,maximum.rows[i].index)),
      el('td',{},result.total?`${n(r.index/result.total*100)}%`:'—'))))));
}

function titleTamerCheck() {
  const modes=[
    ['둘 다 적용',true,true],['칭호만 적용',true,false],
    ['테이머 레벨만 적용',false,true],['둘 다 미적용',false,false],
  ];
  return section(el('h2',{},'칭호·테이머 레벨 중복 적용 검증'),
    el('p',{},'칭호 4.6배와 테이머 레벨 2.755배가 표시 공격력에 포함됐는지 확인 중입니다. 아래 표는 현재 저장된 배율을 사용하며 계정 설정을 변경하지 않습니다.'),
    el('div',{className:'scroll',tabIndex:0,'aria-label':'칭호·테이머 레벨 적용 비교'},el('table',{},
      el('thead',{},el('tr',{},['적용 조건','디지몬·장비 보유효과 적용','디지몬·장비 보유효과 제외'].map(label=>el('th',{scope:'col'},label)))),
      el('tbody',{},modes.map(([label,title,tamer])=>el('tr',{},el('th',{scope:'row'},label),
        [scenarios[0],scenarios[3]].map(mode=>el('td',{},n(calculate(data,state,state.decks.a,{...mode,title,tamer}).total)))))))));
}

function calculationDetails(result) {
  return section(el('h2',{},'디지몬별 배율 내역'),
    el('p',{},'현재 설정의 120초 기대값에서 배율을 한 번에 하나씩 1배로 바꿨을 때의 차이입니다. 각 기여량은 서로 겹칠 수 있습니다.'),
    result.rows.map(row=>el('details',{},el('summary',{},labelOf(row.mon)),
      el('p',{},`입력 공격력 ${n(row.mon.atk)} · 크리티컬 확률 ${n(row.mon.crit)}% · 계산에 사용한 최종 크리티컬 데미지 ${n(row.criticalFinal)}%`),
      row.mon.critFinal===undefined?el('p',{},row.mon.legacyCritical===null
        ? '기존 입력값으로 계산 중입니다. 보관함에서 게임의 최종 크리티컬 데미지를 확인해 입력하세요.'
        : '이전 백업의 크리티컬 값은 확인 전까지 계산에서 보류합니다.'):null,
      el('div',{className:'scroll',tabIndex:0},el('table',{},
        el('thead',{},el('tr',{},['효과','적용 배율','120초 기여량'].map(label=>el('th',{scope:'col'},label)))),
        el('tbody',{},effectContributions(row).map(({name,factor,change})=>el('tr',{},
          el('th',{scope:'row'},name),el('td',{},`×${n(factor)}`),el('td',{},n(change))))))))));
}

function raid() {
  const result=calculateRange(data,state,state.decks.a,scenarios[0]);
  const excluded=calculateRange(data,state,state.decks.a,scenarios[3]);
  const delta=compare(result.expected,excluded.expected);
  return [hero('레이드 덱 계산기','현재 편성의 예상 공격력과 배치효과를 확인하세요.'),
    el('div',{className:'stack'},
      section(el('div',{className:'row between'},el('h2',{},'계산 설정'),el('a',{href:'#account',className:'chip'},'보유효과 수정')),
        el('div',{className:'fields'},
          field('레이드 보스 속성',select([['','중립 · 100%'],...attributes.map(key=>[key,key])],state.settings.boss,value=>settings('boss',value))),
          field('배치효과 % 합산 방식',
            select([['add','합산 · +10%와 +15% → +25%'],['multiply','곱셈 · +10%와 +15% → +26.5%']],state.settings.stacking,value=>settings('stacking',value)),
            '같은 디지몬에게 동시에 적용된 배치효과의 데미지 증가율끼리 계산합니다. 보유효과 배율과 숫자로 더하는 배치효과는 이 설정의 계산 대상에서 제외됩니다.'))),
      state.inventory.length ? null : section(el('h2',{},'편성할 디지몬을 등록하세요'),el('a',{href:'#box',className:'chip'},'보관함 열기 ↗')),
      deck(),
      section(el('h2',{},'120초 덱 공격 지표'),
        el('div',{className:'result-grid'},
          el('article',{className:'metric'},el('h3',{},'전체 효과 적용'),el('strong',{},n(result.expected.total)),rangeLine(result.minimum.total,result.maximum.total)),
          el('article',{className:'metric'},el('h3',{},'디지몬·장비 보유효과 모두 제외'),el('strong',{},n(excluded.expected.total)),rangeLine(excluded.minimum.total,excluded.maximum.total))),
        delta.difference===null?null:el('p',{},`제외 시 기대값 변화량 ${n(delta.difference)}${delta.relative===null?'':` (${n(delta.relative)}%)`}`),
        el('small',{},'굵은 숫자는 기대값입니다. 최소~최대는 추정 공격 횟수를 고정하고 크리티컬과 패시브의 발동 결과가 달라질 때의 범위입니다. 성장단계 미확인 개체가 포함되면 덱 합계가 보류됩니다.')),
      titleTamerCheck(),
      section(fullEffects(result.expected)),
      section(el('h2',{},'디지몬별 예상 공격력'),attackTable(result)),
      calculationDetails(result.expected))];
}

function editor(existing) {
  const mon=existing??newMon('');
  const speciesInput=el('input',{list:'species-list',value:meta(mon)?.name??'',required:true,
    placeholder:'이름 또는 별칭으로 검색'});
  const speciesList=el('datalist',{id:'species-list'},data.species.slice().sort(byName).flatMap(item=>
    [item.name,...item.aliases].map(value=>el('option',{value},[item.attribute,item.stage].filter(Boolean).join(' · ')))));
  const alias=el('input',{value:mon.alias,maxLength:80});
  const attack=number(mon.atk,{required:true});
  const critical=number(mon.crit,{max:100,required:true});
  const criticalDamage=number(existing?mon.critFinal:data.combat.criticalBase,{min:100,required:!existing||mon.critFinal!==undefined});
  const priorCritical=mon.critFinal===undefined && existing
    ? ` 기존 저장값 ${n(mon.legacyCritical??mon.critDmg)}%는 그대로 보존합니다. 게임의 최종 표시값을 확인한 후 입력하세요.` : '';
  const passive=number(mon.passiveDamage),chance=number(mon.passiveChance,{max:100});
  const duration=number(mon.passiveSeconds??30,{min:0.1,max:data.combat.duration,required:true});
  const trigger=select([['start','전투 시작 시'],['afterAttack','공격 턴 직후 · 파티 전원']],
    mon.passiveTrigger??'start',()=>{});
  const attrInputs=Object.fromEntries(attributes.map(attr=>[attr,number(mon.attributes[attr],{placeholder:'100'})]));
  const dialog=el('dialog',{className:'panel'});
  const form=el('form',{className:'stack',onsubmit:event=>{
    event.preventDefault();
    const name=speciesInput.value.trim();
    const species=data.species.find(item=>item.name===name)??data.species.find(item=>item.aliases.includes(name));
    if (!species && (!existing || name)) {announce('목록에서 디지몬을 선택하세요.');return;}
    const value={...mon,speciesId:species?.id??mon.speciesId,alias:alias.value.trim(),
      atk:Number(attack.value),crit:Number(critical.value),
      ...(criticalDamage.value===''?{}:{critFinal:Number(criticalDamage.value)}),
      attributes:Object.fromEntries(attributes.filter(key=>attrInputs[key].value!=='').map(key=>[key,Number(attrInputs[key].value)])),
      passiveDamage:Number(passive.value),passiveChance:Number(chance.value),
      passiveTrigger:trigger.value,passiveSeconds:Number(duration.value)};
    if (apply(d=>{d.inventory=existing?d.inventory.map(r=>r.id===existing.id?value:r):[...d.inventory,value];},false)) {
      if (!existing) inventoryQuery='';
      dialog.close();
      render();
    }
  }},
  el('h2',{},existing?'디지몬 수정':'디지몬 등록'),
  el('p',{},'게임 화면에 표시된 수치를 입력하세요. 괄호 안의 공격력·확률은 표시값에 포함되어 있습니다.'),
  el('div',{className:'fields'},field('종류',speciesInput),speciesList,field('개체 별칭',alias),field('공격력',attack),
    field('크리티컬 확률 (%)',critical),field('최종 크리티컬 데미지 (%)',criticalDamage,
      `게임 표시가 176%이면 176을 입력합니다. 크리티컬 발동 시 1.76배로 계산합니다.${priorCritical}`),
    attributes.map(attr=>field(`${attr} 속성 강화 (%)`,attrInputs[attr])),
    field('패시브 데미지 증가 (%)',passive),field('패시브 발동 확률 (%)',chance),
    field('패시브 발동 조건',trigger),field('패시브 지속 시간 (초)',duration)),
  row(el('button',{type:'submit',className:'primary'},'저장'),button('닫기',()=>dialog.close())));
  if (existing && !meta(mon)) speciesInput.required=false;
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
}

function box() {
  const list=el('div',{className:'stack'});
  function update() {
    const found=sortedInventory().filter(mon=>searchMatch(inventoryQuery,[labelOf(mon),...(meta(mon)?.aliases??[])]));
    list.replaceChildren(...(found.length ? found.map(mon=>{
      const info=meta(mon);
      const quick=number(mon.atk,{required:true,'aria-label':`${labelOf(mon)} 빠른 공격력`});
      return section(el('div',{className:'row between'},el('h2',{},labelOf(mon)),el('span',{className:'chip'},info?.stage??'성장단계 확인 대기')),
        el('p',{},`${info?.attribute??'속성 확인 대기'} · 공격력 ${n(mon.atk)} · 크리티컬 ${n(mon.crit)}%`),
        el('form',{className:'deckbar',onsubmit:event=>{
          event.preventDefault();
          if (apply(d=>{d.inventory.find(record=>record.id===mon.id).atk=Number(quick.value);})) announce('공격력을 저장했습니다.');
        }},quick,el('button',{type:'submit'},'공격력 저장')),
        row(button('수정',()=>editor(mon)),button('복제',()=>apply(d=>{
          d.inventory.push({...structuredClone(mon),id:uid(),alias:mon.alias?`${mon.alias} 복제`:'복제'});
        })),button('삭제',()=>{
          if (!confirm(`“${labelOf(mon)}” 개체를 보관함과 편성에서 삭제할까요?`)) return;
          apply(d=>{
            d.inventory=d.inventory.filter(item=>item.id!==mon.id);
            const remove=slots=>slots.map(id=>id===mon.id?null:id);
            d.decks.a=remove(d.decks.a); d.decks.b=remove(d.decks.b);
            for (const preset of d.decks.presets) preset.slots=remove(preset.slots);
          });
        })));
    }) : [el('p',{},state.inventory.length?'검색 결과가 없습니다.':'등록된 디지몬이 없습니다.')]));
  }
  update();
  return [hero('내 디지몬 보관함',`등록한 디지몬 ${state.inventory.length}개 · 검색어를 지우면 모든 개체를 볼 수 있습니다.`),
    el('div',{className:'stack'},section(field('보관함 검색',el('input',{type:'search',value:inventoryQuery,oninput:event=>{
      inventoryQuery=event.target.value;update();
    }})),row(button('디지몬 등록',()=>editor(),{className:'primary'}))),list)];
}

function account() {
  const values={};
  const a=state.account;
  const input=(key,label,hint)=>{
    values[key]=number(a[key],{required:true});
    return field(label,values[key],hint);
  };
  const flags={};
  const toggle=(key,label)=>{
    flags[key]=a[key];
    return check(label,flags[key],value=>{flags[key]=value;});
  };
  return [hero('계정 공통 설정','저장하면 모든 덱에 반영됩니다. 보유효과는 게임에 표시된 누적 증가율을 입력하세요.'),
    el('form',{className:'stack',onsubmit:event=>{
      event.preventDefault();
      if (apply(d=>{Object.assign(d.account,flags,Object.fromEntries(Object.entries(values).map(([key,v])=>[key,Number(v.value)])));})) announce('계정 설정을 저장했습니다.');
    }},section(el('h2',{},'보유효과'),el('div',{className:'fields'},input('encyclopedia','도감 AP 증가 (%)','표시 공격력 포함 여부 확인 대기 · 별도 배율 가정'),
      input('owned','디지몬 보유 데미지 증가 (%)'),input('equipment','장비 보유 데미지 증가 (%)')),el('p',{},'2,000,000을 입력하면 20,001배로 적용됩니다.')),
    section(el('h2',{},'칭호 · 의상 · 테이머'),el('div',{className:'fields'},
      el('div',{},toggle('titleOn','칭호 적용'),input('titleMultiplier','칭호 능력치 배율','4.6배가 표시 공격력에 포함됐는지 검증 중')),
      el('div',{},toggle('costumeOn','탐험가 의상 적용'),el('small',{},'공격력 ×1.02')),
      el('div',{},toggle('tamerOn','테이머 레벨 적용'),input('tamerMultiplier','테이머 레벨 능력치 배율','2.755배가 표시 공격력에 포함됐는지 검증 중')))),
    row(el('button',{type:'submit',className:'primary'},'계정 설정 저장')))];
}

function effectsPage() {
  const list=el('div',{className:'panel'});
  const speciesNames=new Map(data.species.map(item=>[item.id,item.name]));
  const effects=data.effects.slice().sort(byName);
  function update() {
    const found=effects.filter(effect=>searchMatch(ruleQuery,
      [effect.name,...Object.keys(effect.required).map(id=>speciesNames.get(id)),
        ...(effect.targets??[]).map(id=>speciesNames.get(id))]));
    list.replaceChildren(...(found.length ? found.map(effect=>
      el('article',{className:'rule'},el('h3',{},effect.name),
        el('p',{},`조건 · ${Object.entries(effect.required).map(([id,count])=>`${speciesNames.get(id)} ×${count}`).join(', ')}`),
        el('p',{},`대상 · ${effect.targets===null?'파티 전체':effect.targets.map(id=>speciesNames.get(id)).join(', ')}`)))
      : [el('p',{},'검색 결과가 없습니다.')]));
  }
  update();
  return [el('header',{className:'hero'},el('h1',{},'배치효과')),el('div',{className:'stack'},
    section(field('효과 검색',el('input',{type:'search',value:ruleQuery,oninput:event=>{
      ruleQuery=event.target.value;
      update();
    }}))),list)];
}

function growth() {
  const current=number(0,{required:true}),two=number(0,{required:true,step:1,max:Number.MAX_SAFE_INTEGER}),
    three=number(0,{required:true,step:1,max:Number.MAX_SAFE_INTEGER});
  const result=el('div',{className:'grid'});
  function update() {
    try {
      if (![current,two,three].every(input=>input.checkValidity()) || !numeric(Number(current.value))
        || ![two,three].every(input=>integer(Number(input.value)))) throw Error('누적 증가율과 획득 개수를 확인하세요.');
      const next=simulate(Number(current.value),Number(two.value),Number(three.value));
      result.replaceChildren(...[['예상 누적 보유효과',n(next.total)+'%'],['증가량',n(next.increase)+'%p'],
        ['기존 대비 상대 증가율',n(next.relative)+'%']].map(([label,value])=>
        el('div',{className:'metric'},el('h3',{},label),el('strong',{},value))));
    } catch(error) {result.replaceChildren(el('p',{},error.message));}
  }
  for (const input of [current,two,three]) input.addEventListener('input',update);
  update();
  return [hero('보유효과 성장 시뮬레이터','2%·3% 효과를 더 획득했을 때 누적 보유효과를 계산합니다.'),
    section(el('div',{className:'fields'},field('현재 누적 증가율 (%)',current),field('2% 효과 획득 개수',two),
      field('3% 효과 획득 개수',three)),result)];
}

function backups() {
  const input=el('input',{type:'file',accept:'.json,application/json',onchange:async event=>{
    backupCandidate=undefined;
    try {
      const file=event.target.files[0];
      if (!file) return;
      const json=JSON.parse(await file.text());
      backupCandidate={state:preservePreviousDeck(importBackup(json,data)),version:json.version};
      render();
    } catch(error) {announce(`백업 검증 실패 · ${error.message}`);render();}
  }});
  return [hero('저장 · 백업','보관함, 계정 설정, 프리셋과 계산 설정은 이 브라우저에 저장됩니다.'),
    el('div',{className:'stack'},section(el('h2',{},'내보내기'),row(button('현재 데이터 JSON 백업',()=>download('digimon-raid-backup.json',backup(state)),{className:'primary'}))),
      section(el('h2',{},'백업 복원'),field('JSON 파일 선택',input),
        backupCandidate?el('div',{className:'stack'},
          el('p',{},`검증 완료 · 디지몬 ${backupCandidate.state.inventory.length}개 · 프리셋 ${backupCandidate.state.decks.presets.length}개`),
          backupCandidate.version===1?el('p',{},'v0.5 크리티컬 수치는 보관됩니다. 개체 수정에서 표시 의미를 확인해 증가율을 입력하면 계산에 적용됩니다. 확인할 수 있는 사용자 규칙은 이전 규칙으로 복원됩니다. 나머지 규칙과 공격 횟수 설정은 원본 백업에 보관됩니다.'):null,
          row(button('현재 데이터 백업 후 복원',()=>{
            if (!confirm('현재 보관함, 계정 설정, 편성과 계산 설정을 교체할까요?')) return;
            try {
              download('digimon-raid-before-restore.json',backup(state));
              restore(backupCandidate.state);
              state=backupCandidate.state;backupCandidate=undefined;
              presetSelection='';render();announce('복원했습니다.');
            } catch(error) {announce(error.message);}
          },{className:'primary'}),button('취소',()=>{backupCandidate=undefined;render();}))):null),
      state.settings.legacyArchive?section(el('h2',{},'이전 저장 데이터'),row(button('v0.5 원본 내보내기',()=>
        download('digimon-raid-v05-original.json',{version:1,state:state.settings.legacyArchive})))):null)];
}

const pages={raid,decks:deckLibrary,box,account,effects:effectsPage,growth,backup:backups};
function render() {
  const key=location.hash.slice(1);
  const page=Object.hasOwn(pages,key)?key:'raid';
  for (const link of document.querySelectorAll('#nav a')) {
    if (link.hash==='#'+page) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  try {view.replaceChildren(...pages[page]());}
  catch(error) {view.replaceChildren(hero('화면을 표시할 수 없습니다',error.message));}
}

try {
  data=await loadData();
  state=preservePreviousDeck(loadState(data));
  persist(state,localStorage,['decks']);
  document.querySelector('#version').textContent=`앱 1.0.9 · DB ${data.combat.version}`;
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',()=>{
    try {state=preservePreviousDeck(loadState(data));render();} catch(error) {announce(error.message);}
  });
  render();
} catch(error) {
  view.replaceChildren(hero('데이터를 읽을 수 없습니다',error.message));
}

const install=document.querySelector('#install');
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  install.hidden=false;
  install.onclick=async()=>{await event.prompt();install.hidden=true;};
});
if ('serviceWorker' in navigator) {
  let hadController=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if (hadController) announce('새 버전이 준비되었습니다. 편집을 마친 뒤 새로고침하세요.');
    hadController=true;
  });
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
