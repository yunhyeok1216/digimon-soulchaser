import {n} from '../public/js/dom.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateData} from '../public/js/data.js';
import {attackCounts,calculate,calculateRange,compare,scenarios,simulate} from '../public/js/engine.js';
import {backup,defaults,importBackup,loadState,newMon,normalizeSlots,preservePreviousDeck,persist,restore} from '../public/js/storage.js';

const data=Object.fromEntries(['species','effects','combat'].map(key=>[
  key,JSON.parse(readFileSync(new URL(`../public/data/${key}.json`,import.meta.url)))
]));
const species=name=>data.species.find(row=>row.name===name);
const rule=id=>data.effects.find(row=>row.id===id);
const close=(value,expected,tolerance=1e-9)=>assert.ok(Math.abs(value-expected)<=tolerance,`${value} ≠ ${expected}`);
function team(names=['아구몬'], fields={}) {
  const state=defaults();
  state.inventory=names.map(name=>({...newMon(species(name).id),atk:100,...fields}));
  state.decks.a=normalizeSlots(state.inventory.map(mon=>mon.id));
  return state;
}
const result=(state,mode=scenarios[0],database=data,deck='a')=>calculate(database,state,state.decks[deck],mode);
const memory=()=>{
  const values=new Map();
  return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
};

test('참조 무결성과 초기 데이터 수량',()=>{
  validateData(data);
  assert.equal(data.species.length,277);
  assert.ok(data.species.every(mon=>mon.stage&&mon.attribute));
  assert.equal(data.effects.length,208);
  assert.equal(data.effects.filter(r=>r.required[species('플래티나워매몬').id]&&r.value===10).length,1);
  assert.throws(()=>validateData({...data,effects:[{...rule('r046'),required:{bad:1}}]}),/참조/);
});

test('추가 디지몬의 속성과 다크니스 모드의 별도 배치 효과',()=>{
  const attributes = {'에이션트볼케몬':'바이러스','쿼츠몬':'프리','아폴로몬:다크니스 모드':'바이러스',
    '플래티나워매몬':'바이러스','황금무사몬':'바이러스','코테몬':'데이터','무사몬':'바이러스','아수라몬':'백신'};
  for (const [name,attribute] of Object.entries(attributes)) assert.equal(species(name).attribute,attribute);
  const state=team(['아폴로몬:다크니스 모드','아구몬']);
  assert.equal(result(state).rows[1].set,1.15);
  assert.equal(species('아폴로몬:다크니스 모드').stage,'초궁극체');
  assert.ok(Number.isFinite(result(state).total));
  assert.ok(!result(team(['아폴로몬','아구몬'])).active.some(effect=>effect.id==='r208'));
});

test('가지몬 계열 속성, 츄몬 효과 정정, 래피드몬과 메탈시드라몬의 별도 조건',()=>{
  for (const [name,attribute,stage] of [
    ['가지몬','바이러스','성장기'],['머슈몬','바이러스','성장기'],['호크몬','프리','성장기'],
    ['코테몬','데이터','성장기'],['무사몬','바이러스','성숙기'],['아수라몬','백신','완전체']
  ]) {
    for(const form of [name,name+'(전회)']){
      assert.equal(species(form).attribute,attribute);
      assert.equal(species(form).stage,stage);
    }
  }
  assert.equal(species('스타몬(전회)'),undefined);
  assert.deepEqual(rule('r026').required,{[species('스카몬(전회)').id]:1});
  assert.equal(rule('r026').value,100);
  assert.equal(rule('r026').targets,null);
  assert.deepEqual(result(team(['스카몬(전회)'])).active.map(effect=>effect.id),['r026']);
  assert.deepEqual(rule('r027').required,{[species('츄몬(전회)').id]:1});
  assert.ok(result(team(['츄몬(전회)'])).active.some(effect=>effect.id==='r027'));
  assert.equal(rule('r130').required[species('래피드몬(전회)').id],1);
  assert.equal(rule('r130').required[species('메탈시드라몬').id],1);
  const state=team(['츄몬(전회)','아구몬']);
  state.inventory[0].speciesId='d268';
  state.inventory[1].speciesId='d267';
  const saved=importBackup(backup(state),data);
  assert.equal(saved.inventory[0].speciesId,species('츄몬(전회)').id);
  assert.equal(saved.inventory[1].legacyName,'스타몬(전회)');
  assert.equal(saved.inventory[1].speciesId,null);
  assert.deepEqual(saved.decks,state.decks);
});

test('등록된 배치효과 208개는 조건을 채운 편성에서 모두 발동한다',()=>{
  const names=new Map(data.species.map(record=>[record.id,record.name]));
  for (const effect of data.effects) {
    const required=Object.entries(effect.required).flatMap(([id,count])=>Array(count).fill(names.get(id)));
    const state=team(required);
    const isolated={...data,effects:[effect]};
    state.settings.ruleOverrides[effect.id]=false;
    const full=result(state,scenarios[0],isolated);
    assert.ok(full.active.some(row=>row.id===effect.id),effect.name);
    for (const row of full.rows) {
      const applies=effect.targets===null || effect.targets.includes(row.mon.speciesId);
      assert.deepEqual(row.appliedEffects.map(entry=>entry.id),applies?[effect.id]:[],effect.name);
      assert.equal(row.set,applies && effect.kind==='percent'?1+effect.value/100:1,effect.name);
      assert.equal(row.flat,applies && effect.kind==='flat'?effect.value:0,effect.name);
    }
    state.decks.a[required.length-1]=null;
    assert.equal(result(state,scenarios[0],isolated).active.length,0,effect.name);
  }
});

test('알파몬 동시 편성 효과 10%는 파티 전체에 적용된다',()=>{
  const state=team(['알파몬','알파몬:왕룡검','아구몬']);
  const pair=rule('r100');
  assert.equal(pair.value,10)
  assert.equal(pair.targets,null);
  const isolated={...data,effects:[pair]};
  const active=result(state,scenarios[0],isolated);
  assert.equal(active.active[0].id,'r100');
  assert.deepEqual(active.rows.map(row=>row.set),[1.1,1.1,1.1]);
  for(const name of ['알파몬','알파몬:왕룡검']){
    const standalone=data.effects.find(effect=>Object.keys(effect.required).length===1&&effect.required[species(name).id]);
    assert.equal(standalone.value,15);
  }
  state.decks.a[1]=null;
  assert.ok(!result(state).active.some(effect=>effect.id==='r100'));
});

test('원본 계열 프리셋은 명시된 계열의 전회 형태도 적용 대상으로 삼는다',()=>{
  for(const effect of data.effects.filter(effect=>Number(effect.id.slice(1))<=199&&effect.name.includes('계열('))){
    for(const id of effect.targets){
      const form=species(data.species.find(mon=>mon.id===id).name+'(전회)');
      if(form)assert.ok(effect.targets.includes(form.id),effect.name);
    }
  }
  assert.equal(rule('r130').targets,null);
});

test('공격 직후 파티 패시브는 후속 공격에만 확률과 지속 시간을 적용한다',()=>{
  const state=team(['아구몬','파피몬']);
  Object.assign(state.inventory[0],{passiveTrigger:'afterAttack',passiveChance:60,passiveDamage:7,passiveSeconds:30});
  const database=structuredClone({...data,effects:[]});
  database.combat.stages.성장기.maxActions=5;
  const full=result(state,scenarios[0],database);
  for (const row of full.rows) {
    close(row.partyPassive,1+.6*.07*4/5);
    close(row.index,500*(1+.6*.07*4/5));
  }
  state.inventory[0].passiveSeconds=20;
  assert.deepEqual(result(state,scenarios[0],database).rows.map(row=>row.partyPassive),[1,1]);
  state.inventory[0].passiveTrigger='start';
  const initial=result(state,scenarios[0],database);
  close(initial.rows[0].passive,1);
  state.inventory[0].passiveSeconds=30;
  close(result(state,scenarios[0],database).rows[0].passive,1+.042/5);
  delete state.inventory[0].passiveSeconds;
  close(result(state,scenarios[0],database).rows[0].passive,1.042);
  close(initial.rows[1].passive,1);
  assert.deepEqual(importBackup(backup(state),data).inventory,state.inventory);
});

test('최소와 최대는 가능한 크리티컬과 지속 패시브 발동만 반영한다',()=>{
  const state=team(['아구몬'],{crit:50,passiveChance:50,passiveDamage:20,passiveSeconds:30});
  const database=structuredClone({...data,effects:[]});
  database.combat.stages.성장기.maxActions=5;
  const range=()=>calculateRange(database,state,state.decks.a,scenarios[0]);
  let values=range();
  close(values.minimum.total,500);
  close(values.maximum.total,676);
  close(values.expected.total,586.5);
  Object.assign(state.inventory[0],{crit:100,passiveChance:0});
  values=range();
  for (const result of Object.values(values)) close(result.total,650);
  Object.assign(state.inventory[0],{crit:0,passiveChance:100,passiveTrigger:'afterAttack'});
  values=range();
  for (const result of Object.values(values)) close(result.total,580);
});

test('큰 지표는 쉼표를 사용한 전체 숫자로 표시한다',()=>{
  assert.equal(n(4.50676e16),'45,067,600,000,000,000');
});

test('네 보유효과 조건이 각각 독립적이며 다른 배율을 보존한다',()=>{
  const state=team();
  Object.assign(state.account,{owned:2_000_000,equipment:200,encyclopedia:50,titleOn:true,titleMultiplier:2,costumeOn:true});
  const original=structuredClone(state);
  const factors=[20001*3,3,20001,1];
  scenarios.forEach((mode,i)=>{
    const row=result(state,mode).rows[0];
    close(row.attack,100*1.5*factors[i],1e-6);
    close(row.index,row.attack*row.counts.normal,1e-5);
  });
  assert.deepEqual(state,original);
});

test('원본 효과를 기본 적용하고 기존 덱 B를 덱 보관함으로 옮긴다',()=>{
  assert.ok(data.effects.every(effect=>effect.status!=='pending' && effect.defaultEnabled));
  const state=team(['아구몬','가지몬']);
  state.decks.b=normalizeSlots([state.inventory[1].id]);
  const oldA=[...state.decks.a], oldB=[...state.decks.b];
  preservePreviousDeck(state);
  preservePreviousDeck(state);
  assert.deepEqual(state.decks.a,oldA);
  assert.equal(state.decks.presets.length,1);
  assert.deepEqual(state.decks.presets[0].slots,oldB);
  assert.equal(state.decks.presets[0].name,'이전 편성');
  assert.ok(state.decks.b.every(id=>id===null));
});

test('최종 크리티컬과 문장 증가분을 계산하며 예전 적용 플래그는 무시한다',()=>{
  const state=team(['아구몬'],{crit:100,critDmg:176});
  const original=structuredClone(state.inventory[0]);
  assert.equal(result(state).rows[0].critical,3.06);
  assert.deepEqual(importBackup(backup(state),data).inventory[0],original);
  state.inventory[0].critFinal=176;
  assert.equal(result(state).rows[0].critical,1.76);
  assert.equal(state.inventory[0].critDmg,176);
  state.inventory[0].crit=47;
  close(result(state).rows[0].critical,1.3572);
  const saved=result(state,scenarios[3]);
  Object.assign(state.account,{titleMultiplier:4.6,tamerMultiplier:2.755,titleOn:true,tamerOn:true,costumeOn:true,
    ownership:{title:'yes'},effectOwnership:{d278:{threeDigimon:true,threeMedals:false}}});
  close(result(state,scenarios[3]).total,saved.total);
  Object.assign(state.account,{crestCourage:10,crestLight:20,crestPurity:5});
  const added=result(state,scenarios[3]).rows[0];
  close(added.accountFactor,1.1);
  close(added.critical,1+0.52*0.96);
  assert.deepEqual(importBackup(backup(state),data).account,state.account);
});

test('크리티컬 실측 비율, 기대값, 속성 강화 및 패시브',()=>{
  const state=team(['아구몬'],{atk:545839,crit:100,critDmg:46});
  close(result(state).rows[0].attack,960676,1.0);
  Object.assign(state.inventory[0],{crit:60,passiveChance:80,passiveDamage:17,attributes:{백신:80,데이터:100,바이러스:110}});
  for (const [boss,factor] of [['백신',.8],['데이터',1],['바이러스',1.1]]) {
    state.settings.boss=boss;
    const row=result(state).rows[0];
    close(row.critical,1.456);close(row.passive,1.136);close(row.attribute,factor);
  }
});

test('종류가 같아도 개체는 구분하고 중복 개체를 제외한다',()=>{
  const state=team(['아구몬','아구몬','아구몬','아구몬(전회)']);
  const [a,b]=state.decks.a;
  assert.notEqual(a,b);
  assert.deepEqual(normalizeSlots([a,a,b]),[a,null,b,null,null]);
  state.settings.ruleOverrides.r199=false;
  const calculated=result(state);
  assert.equal(calculated.rows.length,4);
  assert.ok(calculated.active.some(effect=>effect.id==='r199'));
  for (const row of calculated.rows) {
    assert.equal(row.flat,115);
    assert.equal(row.attack,215);
  }
  state.decks.a=[a,a,b,null,null];
  assert.ok(!result(state).active.some(effect=>effect.id==='r199'));
});

test('가오몬 정정 조건과 계열 대상, 코테몬 세트 및 깡딜',()=>{
  const state=team(['가오몬(전회)','가오가몬(전회)','마하가오가몬(전회)','미라쥬가오가몬','아구몬']);
  const calculated=result(state);
  assert.ok(calculated.active.some(effect=>effect.id==='r046'));
  assert.deepEqual(calculated.rows.map(row=>row.set),[1.05,1.05,1.05,1.05,1]);
  state.inventory[1].speciesId=species('가오몬(전회)').id;
  assert.ok(!result(state).active.some(effect=>effect.id==='r046'));
  const kote=team(['코테몬(전회)','무사몬(전회)','아수라몬(전회)','황금무사몬','코테몬']);
  assert.deepEqual(result(kote).rows.map(row=>row.flat),[400,400,400,400,400]);
  assert.deepEqual(result(kote).rows.map(row=>row.set),[1,1,1,1.05,1.05]);
  const triplet=team(['코테몬','코테몬','코테몬','코테몬(전회)','아구몬']);
  assert.deepEqual(result(triplet).rows.map(row=>row.flat),[115,115,115,115,100]);
});

test('파티 퍼센트 중첩 방식을 변경한다',()=>{
  const state=team(['에이션트볼케몬','쿼츠몬','플래티나워매몬','아구몬']);
  close(result(state).rows.at(-1).set,1.35);
  state.settings.stacking='multiply';
  close(result(state).rows.at(-1).set,1.10*1.15*1.10);
});

test('정수 공격 횟수, 팔라딘 2타, 특수공격 대체 및 보류',()=>{
  const paladin=species('황제드라몬:팔라딘모드');
  const base=attackCounts(paladin,data.combat);
  assert.equal(base.normal,34);
  assert.equal(base.normalHits,68);
  close(base.hitFactor,1.1);
  const state=team([paladin.name]);
  const database=structuredClone({...data,effects:[]});
  close(result(state,scenarios[0],database).total,34*110);
  const stage=database.combat.stages[paladin.stage];
  Object.assign(stage,{specialCount:3,specialCoefficient:2,specialMode:'unknown'});
  assert.equal(result(state,scenarios[0],database).rows[0].counts.special,0);
  stage.specialMode='replace';
  const replacement=result(state,scenarios[0],database).rows[0];
  assert.equal(replacement.counts.normal,31);
  assert.equal(replacement.counts.special,3);
  close(replacement.index,31*110+3*200);
  stage.specialMode='additional';
  close(result(state,scenarios[0],database).total,34*110+3*200);
});

test('A/B 차이, 효과 변화, 계정 설정과 개체 업데이트',()=>{
  const state=team(['쿼츠몬','아구몬']);
  const [quartz,agu]=state.decks.a;
  state.decks.a=normalizeSlots([agu]);
  state.decks.b=normalizeSlots([agu,quartz]);
  state.decks.presets.push({id:'preset',name:'B',slots:state.decks.b.slice()});
  const a=result(state), b=result(state,scenarios[0],data,'b');
  assert.equal(compare(a,b).difference,b.total-a.total);
  assert.ok(compare(a,b).gained.some(e=>e.name.includes('쿼츠몬')));
  assert.ok(compare(b,a).lost.some(e=>e.name.includes('쿼츠몬')));
  state.account.owned=100;
  close(result(state).total,a.total*2);
  close(result(state,scenarios[0],data,'b').total,b.total*2);
  state.inventory[1].atk=250;
  const refreshed=calculate(data,state,state.decks.presets[0].slots,scenarios[0]);
  assert.equal(refreshed.rows[0].mon.atk,250);
});

test('성장단계 정보를 모르면 불완전한 덱 합계와 증감률을 보류한다',()=>{
  const state=team(['아구몬','가지몬']);
  state.decks.b=normalizeSlots([state.decks.a[0]]);
  const incomplete={...data,species:data.species.map(mon=>mon.name==='가지몬'?{...mon,stage:null}:mon)};
  for (const mode of scenarios) {
    const a=result(state,mode,incomplete), b=result(state,mode,incomplete,'b');
    assert.ok(a.rows[0].index>0);
    assert.ok(a.rows[1].attack>0);
    assert.equal(a.rows[1].index,null);
    assert.equal(a.total,null);
    assert.equal(compare(a,b).difference,null);
    assert.equal(compare(b,a).relative,null);
  }
});

test('백업 왕복, 마이그레이션, 이름 변경 및 공용 DB 업데이트',()=>{
  const storage=memory();
  const legacy={version:1,state:{account:{owned:88,critOn:true},mons:{리레스몬:{atk:3500,crit:60,critDmg:'176',attrBonuses:{백신:80}},기타:{atk:77}},
    slots:['리레스몬','리레스몬','기타'],presets:{레이드:['리레스몬']},rules:{140:true},
    targetAttribute:'백신',customRules:[{id:'my',label:'이전 규칙',required:['리레스몬'],kind:'percent',value:11,target:'party',enabled:true}]}};
  const migrated=importBackup(legacy,data);
  assert.equal(migrated.inventory[0].speciesId,species('리리스몬').id);
  assert.equal(migrated.inventory[0].legacyCritical,176);
  assert.equal(migrated.inventory[1].legacyName,'기타');
  assert.equal(migrated.account.owned,88);
  assert.equal(migrated.decks.a[1],null);
  assert.equal(migrated.decks.presets[0].slots[0],migrated.inventory[0].id);
  assert.equal(migrated.settings.legacyEffects.length,1);
  assert.equal(result(migrated).rows[0].critical,1);
  assert.equal(result(migrated).rows[0].set,1.21);
  assert.deepEqual(importBackup(JSON.parse(JSON.stringify(backup(migrated))),data),migrated);
  assert.throws(()=>importBackup({...legacy,state:{...legacy.state,slots:['누락']}},data));
  restore(migrated,storage);
  const next=structuredClone(data);
  next.species.find(row=>row.name==='리리스몬').name='변경된 리리스몬';
  assert.deepEqual(loadState(next,storage),migrated);
  assert.equal(result(migrated,scenarios[0],next).rows[0].name,'변경된 리리스몬');
  const preexisting=memory();
  preexisting.setItem('digimon-raid-v01',JSON.stringify(legacy.state));
  const loaded=loadState(data,preexisting);
  persist(loaded,preexisting);
  assert.deepEqual(loadState(data,preexisting),loaded);
});

test('성장 시뮬레이터는 큰 보유율과 작은 증가도 표현한다',()=>{
  const current=2_000_000;
  const calculated=simulate(current,2,3);
  close(calculated.total,(100+current)*1.02**2*1.03**3-100,1e-8);
  close(calculated.increase,calculated.total-current);
  close(calculated.relative,(1.02**2*1.03**3-1)*100);
  assert.equal(simulate(1e50,0,0).total,1e50);
  assert.throws(()=>simulate(current,1e10,0),/계산 범위/);
});
