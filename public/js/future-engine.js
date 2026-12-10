import {attackCounts,evaluateRules,setMultiplier} from './engine.js';

export const roles=['딜러','탱커','힐러'];
const positive=x=>typeof x==='number' && Number.isFinite(x) && x>0;
const fail=message=>{throw new Error(message);};

export function validateGrowth(model) {
  if(!model?.version || !model.source || !positive(model.eternalFactor)) fail('성장 모델의 버전, 출처 또는 성장 배율을 확인하세요.');
  for(const key of ['breakthrough','transcendence','completionLevels']){
    const values=model[key];
    if(!Array.isArray(values)||values.length!==7||!values.every((x,i)=>positive(x) && (!i||x>values[i-1]))){
      fail('성장 모델의 '+key+' 항목을 확인하세요.');
    }
  }
  if(model.completionLevels[0]!==20||!model.completionLevels.every(Number.isInteger)) fail('초월 완료 레벨이 올바르지 않습니다.');
  return model;
}

export function stages(model) {
  return [
    {id:'origin',label:'태초 9레벨',stars:0,transcend:0,level:9,factor:1/model.eternalFactor},
    ...model.breakthrough.map((value,stars)=>({id:'s'+stars,label:'영원 20레벨 '+stars+'성',stars,transcend:0,level:20,
      factor:value/model.breakthrough[0]})),
    ...model.transcendence.slice(1).map((value,index)=>{
      const transcend=index+1,level=model.completionLevels[transcend];
      return {id:'t'+transcend,label:transcend+'초월 완료 · Lv.'+level,stars:6,transcend,level,
        factor:model.breakthrough[6]/model.breakthrough[0]*(value/model.transcendence[0])};
    }),
  ];
}

export function measure(record,model) {
  if(record.method==='unknown') return null;
  if(record.method==='direct'){
    if(!positive(record.origin)) fail('태초 9레벨 공격력을 입력하세요.');
    const eternal=record.origin*model.eternalFactor;
    if(!positive(eternal)) fail('환산 공격력 범위를 초과했습니다.');
    return {origin:record.origin,eternal};
  }
  if(record.method!=='reverse') fail('확보 방식을 확인하세요.');
  const stage=stages(model).find(s=>s.id!=='origin' && s.level===record.level
    && s.stars===record.stars && s.transcend===record.transcend);
  if(!stage) fail('영원 20레벨 강화돌파 또는 초월 완료 레벨에서만 역산할 수 있습니다.');
  if(!positive(record.attack)||!Number.isFinite(record.gear)||record.gear<0||record.gear>=record.attack){
    fail('표시 공격력과 괄호 안 장비 보정값을 확인하세요.');
  }
  const eternal=(record.attack-record.gear)/stage.factor;
  const origin=eternal/model.eternalFactor;
  if(!positive(eternal)||!positive(origin))fail('환산 공격력 범위를 초과했습니다.');
  return {eternal,origin};
}

export function validateStandards(document,species,model) {
  if(!document?.version || !Array.isArray(document.records)) fail('공용 공격력 JSON 형식이 올바르지 않습니다.');
  const known=new Set(species.map(s=>s.id)), ids=new Set();
  for(const row of document.records){
    if(!known.has(row.speciesId)||ids.has(row.speciesId)) fail('미등록 또는 중복 종류 ID · '+row.speciesId);
    ids.add(row.speciesId);
    if(row.role!==null&&!roles.includes(row.role)) fail('역할 오류 · '+row.speciesId);
    if(!['verified','pending','estimated'].includes(row.status)||!row.source?.trim()||!row.patch?.trim()) fail('출처, 패치, 검증 상태가 필요합니다 · '+row.speciesId);
    if(row.direct){
      measure({...row.direct,method:'direct'},model);
      if(!row.role) fail('역할을 지정하세요 · '+row.speciesId);
    }
    if(row.reverse){
      measure({...row.reverse,method:'reverse'},model);
      if(!row.role) fail('역할을 지정하세요 · '+row.speciesId);
    }
  }
  return document;
}

export function standard(row,model) {
  const direct=row?.direct?measure({...row.direct,method:'direct'},model):null;
  const reverse=row?.reverse?measure({...row.reverse,method:'reverse'},model):null;
  const selected=direct??reverse;
  return selected?{...selected,method:direct?'direct':'reverse',status:(row.direct??row.reverse).status??row.status,
    difference:direct&&reverse?reverse.origin-direct.origin:null}:null;
}

export async function loadFuture(species,root=new URL('../data/',import.meta.url)){
  const [model,document]=await Promise.all(['growth','standard-attack'].map(async name=>{
    const response=await fetch(new URL(name+'.json',root));
    if(!response.ok) fail('미래 덱 데이터 로드 실패 · '+name);
    return response.json();
  }));
  return {model:validateGrowth(model),document:validateStandards(document,species,model)};
}

export function candidate(species,row,model,stage,id=species.id){
  const max=stages(model).find(item=>item.id===stage);
  if(!max) fail('목표 육성 단계를 확인하세요.');
  const base=standard(row,model);
  const attack=base?(max.id==='origin'?base.origin:base.eternal*max.factor):null;
  if(attack!==null&&!positive(attack)) fail('목표 공격력 범위를 초과했습니다.');
  return {id,speciesId:species.id,name:species.name,role:row?.role??null,
    attribute:species.attribute,stage:max.id,stageLabel:max.label,base,attack,estimated:Boolean(base && (base.method==='reverse'||base.status!=='verified')),
    difference:base?.difference??null};
}

export const bossAdvantage={'백신':'데이터','바이러스':'백신','데이터':'바이러스'};

// 일반체 육성 후보로 사용자가 지정한 종류 ID.
const easyGrowthIds=new Set([
  'd181','d083','d235','d279','d058','d094','d126','d174','d250',
  'd258','d259','d039','d080','d125','d127','d202','d203','d021',
  'd090','d055','d097','d093','d119','d087','d101','d112','d277'
]);
export const easyGrowthLoss=0.03;

export const platinumEnhancement={
  0:{백신:60,데이터:140,바이러스:100},
  10:{백신:70,데이터:170,바이러스:120},
  15:{백신:80,데이터:195,바이러스:135},
  20:{백신:95,데이터:245,바이러스:160}
};

// 장비 세트 자료(2026-09-24)와 사용자 확인으로 식별한 크리티컬 유형.
const critGearIds=new Set([
  'd142','d260','d096','d156','d123','d014','d136','d249','d210','d135',
  'd257','d165','d046','d038','d098','d086','d120','d185',
  'd116','d241','d026','d057','d191','d102','d151','d031','d041','d170','d104','d113',
  'd199','d235','d181','d250','d055','d127','d203','d083','d119','d093','d090',
  'd125','d080','d087','d259','d021','d270','d277','d278'
]);

export function gearCritMultiplier(eligible,enabled){
  return enabled?(1+(eligible?0.54:0.49)*0.76)/(1+0.49*0.76):1;
}

export function publicCandidates(species,standards,model,stage,combat,boss,platinumPercent=platinumEnhancement[20][boss],gearCrit=false,mixed=false,allowReincarnated=false){
  const rows=[];
  for(const mon of species){
    const platinum=mon.name==='플래티나워매몬';
    if((!mixed&&!platinum&&mon.attribute!==bossAdvantage[boss]) || (!allowReincarnated&&mon.name.includes('(전회)')))continue;
    const entry=candidate(mon,standards.get(mon.id),model,stage);
    const counts=attackCounts(mon,combat);
    const raidWeight=counts.normal*counts.hitFactor+counts.special*(counts.coefficient??0);
    if(entry.attack!==null && entry.base.status!=='pending' && entry.role && counts.stageKnown && raidWeight>0){
      rows.push({...entry,platinum,easyGrowth:easyGrowthIds.has(mon.id),attributeFactor:platinum?platinumPercent/100:mon.attribute===bossAdvantage[boss]?2.45:1,raidWeight,critFactor:gearCritMultiplier(mon.gearSet ? mon.gearSet==='critical' : critGearIds.has(mon.id),gearCrit),attacks:counts.normal+counts.special,timing:counts.status});
    }
  }
  return rows;
}

export function scoreFuture(team,effects,species,settings){
  const active=evaluateRules(team,effects,settings,species).filter(effect=>effect.active);
  const rows=team.map(member=>{
    const applies=active.filter(effect=>effect.targets===null||effect.targets.includes(member.speciesId));
    const multiplier=setMultiplier(applies.filter(effect=>effect.kind==='percent'),settings.stacking);
    const flat=applies.filter(effect=>effect.kind==='flat').reduce((sum,effect)=>sum+effect.value,0);
    const final=member.attack===null?null:member.attack*multiplier;
    return {...member,multiplier,flat,final,raidIndex:final===null?null:final*(member.raidWeight??1)*(member.attributeFactor??1)*(member.critFactor??1)};
  });
  const total=rows.some(row=>row.final===null)?null:rows.reduce((sum,row)=>sum+row.raidIndex,0);
  if(total!==null&&!Number.isFinite(total)) fail('덱 공격력 범위를 초과했습니다.');
  return {rows,active,total,estimated:rows.some(row=>row.estimated)};
}
