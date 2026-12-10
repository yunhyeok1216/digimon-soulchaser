import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bossAdvantage,candidate,gearCritMultiplier,measure,publicCandidates,scoreFuture,stages,standard,validateGrowth,validateStandards} from '../public/js/future-engine.js';
import {easyGrowthAlternative,rankAlternatives,searchFuture} from '../public/js/future-search.js';
import {draftToDocument,exportCSV,importCSV,draftsFromRaid} from '../public/js/future-import.js';
import {loadFutureState,saveFutureState} from '../public/js/future-storage.js';
const read=key=>JSON.parse(readFileSync(new URL('../public/data/'+key+'.json',import.meta.url)));
const model=validateGrowth(read('growth')), list=stages(model), species=read('species');
const type=name=>species.find(s=>s.name===name);
const kinds=new Map(species.map(s=>[s.id,s]));
const rules=read('effects');
const settings={stacking:'add',ruleOverrides:{},allPending:false};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} vs ${expected}`);
function mon(name,origin,role='딜러'){
  return candidate(type(name),{direct:{origin},role,status:'verified'},model,'s0');
}

test('직접 입력, 강화돌파·초월 완료 배율, 장비 보정과 역산 왕복',()=>{
  const base=measure({method:'direct',origin:300},model);
  close(base.eternal,11760);
  assert.equal(list.length,14);
  for(const stage of list.filter(s=>s.id!=='origin')){
    const attack=base.eternal*stage.factor+120;
    const inverse=measure({method:'reverse',attack,gear:120,level:stage.level,stars:stage.stars,transcend:stage.transcend},model);
    close(inverse.origin,300);
    close(inverse.eternal*stage.factor+120,attack);
  }
  close(list.find(s=>s.id==='s6').factor,13535/11757);
  close(list.find(s=>s.id==='t6').factor,13535/11757*3843/1168);
  for(const input of [{stars:0,transcend:0,level:19},{stars:6,transcend:1,level:23},{stars:5,transcend:2,level:28}]){
    assert.throws(()=>measure({method:'reverse',attack:100,gear:10,...input},model),/완료 레벨/);
  }
  assert.throws(()=>measure({method:'reverse',attack:100,gear:101,level:20,stars:0,transcend:0},model),/보정값/);
});

test('실측 우선, 역산 차이, 미확인 공격력, 기존 후보 이관',()=>{
  const unknown=candidate(type('아구몬'),null,model,'s0');
  assert.equal(scoreFuture([unknown],rules,kinds,settings).total,null);
  assert.equal(mon('아구몬',100).estimated,false);
  const row={direct:{origin:100},reverse:{attack:1000,gear:0,stars:0,transcend:0,level:20}};
  assert.equal(standard(row,model).origin,100);
  assert.ok(standard(row,model).difference<0);
  const storage={data:new Map(),getItem(key){return this.data.get(key)??null;},setItem(key,value){this.data.set(key,value);}};
  storage.setItem('soulchaser.raid.v2.inventory','preserved');
  const ids=new Set(species.map(s=>s.id)), stages=new Set(list.map(s=>s.id));
  storage.setItem('soulchaser.future.v1',JSON.stringify({slots:[{speciesId:unknown.speciesId}],stage:'s0',plans:{[unknown.speciesId]:{origin:100,stage:'s6'}}}));
  const state=loadFutureState(stages,ids,storage);
  assert.deepEqual(state,[{speciesId:unknown.speciesId,stage:'s6'}]);
  saveFutureState([{...state[0],attack:5000}],storage);
  assert.deepEqual(loadFutureState(stages,ids,storage),state);
  assert.equal(storage.getItem('soulchaser.raid.v2.inventory'),'preserved');
});

test('파티와 특정 대상, 동일 종류 3마리, 합산·곱셈, 정수 효과 분리',()=>{
  const ids=[type('아구몬').id,type('쿼츠몬').id];
  const make=(id,required,targets,value,kind='percent')=>({id,required,targets,value,kind,status:'verified',stacking:'settings'});
  const effects=[make('one',{[ids[1]]:1},null,10),make('three',{[ids[0]]:3},[ids[0]],15),
    make('flat',{[ids[0]]:3},null,100,'flat')];
  const team=[mon('아구몬',100),mon('아구몬',100),mon('아구몬',100),mon('쿼츠몬',100)];
  const add=scoreFuture(team,effects,kinds,settings);
  const mul=scoreFuture(team,effects,kinds,{...settings,stacking:'multiply'});
  close(add.rows[0].final,3920*1.25);
  close(mul.rows[0].final,3920*1.10*1.15);
  close(add.rows[3].final,3920*1.10);
  assert.equal(add.rows[3].flat,100);
  assert.equal(scoreFuture(team.slice(1),effects,kinds,settings).active.length,1);
});

test('역할 조합과 미보유 후보 완전 탐색, 작은 집합의 최적값 대조',()=>{
  const all=[mon('아구몬',100),mon('파피몬',120),mon('가오몬',130),mon('쿼츠몬',200),
    mon('코테몬',60,'탱커'),mon('무사몬',70,'힐러'),mon('아수라몬',80,'딜러')];
  const search=format=>searchFuture({candidates:all,effects:rules,species:kinds,settings,format});
  const clan=search('clan');
  assert.equal(clan.approximate,false);
  assert.equal(clan.valid,10);
  assert.ok(clan.ranked[0].rows.some(x=>x.name==='쿼츠몬'));
  assert.deepEqual(clan.ranked[0].rows.map(x=>x.role).sort(),['딜러','딜러','딜러','탱커','힐러']);
  const raid=search('raid');
  assert.equal(raid.valid,1);
  assert.equal(raid.ranked[0].rows.every(x=>x.role==='딜러'),true);
  const exhaustive=[];
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
    exhaustive.push(scoreFuture(all.filter((_,k)=>k!==i&&k!==j),rules,kinds,settings).total);
  }
  close(search('free').ranked[0].total,Math.max(...exhaustive));
  assert.equal(search('free').ranked.length,10);
  assert.equal(searchFuture({candidates:all,effects:rules,species:kinds,settings,format:'free',budget:1}).approximate,true);
});

test('CSV 검증, 기존 보관함 로컬 초안, 공용 JSON 검사',()=>{
  const row={name:'아구몬',method:'direct',role:'딜러',origin:100,patch:'테스트',source:'실측, 1회',status:'verified'};
  const parsed=importCSV(exportCSV([row]));
  assert.equal(parsed[0].source,row.source);
  const check=draftToDocument([row],species,model,'v1');
  assert.equal(check.document.records[0].direct.eternal,3920.0000000000005);
  assert.equal(draftToDocument([row,row],species,model,'v1').results[1].message,'중복 데이터 또는 역할 불일치');
  assert.ok(draftToDocument([{...row,name:'없음'}],species,model,'v1').results[0].message);
  assert.ok(draftToDocument([{...row,role:''}],species,model,'v1').results[0].message);
  assert.equal(draftsFromRaid({state:{inventory:[{speciesId:type('아구몬').id,atk:5000}]}},species)[0].attack,5000);
  validateStandards(read('standard-attack'),species,model);
});


test('공용 실측 우선과 메기드라몬 영원20 역산, 보스별 추정 120초와 교환 후보',()=>{
  const rows=new Map(read('standard-attack').records.map(row=>[row.speciesId,row]));
  assert.equal(rows.size,119);
  const alpha=rows.get(type('알파몬:왕룡검').id);
  assert.equal(standard(alpha,model).origin,501);
  assert.ok(alpha.reverse && standard(alpha,model).difference>0);
  const megidra=standard(rows.get(type('메기드라몬').id),model);
  close(megidra.eternal,15468);
  close(megidra.origin,15468/39.2);
  for(const [boss,attribute] of Object.entries(bossAdvantage)){
    const candidates=publicCandidates(species,rows,model,'t6',read('combat'),boss);
    assert.ok(candidates.length>=5 && candidates.every(x=>(x.attribute===attribute||x.platinum)&&x.attacks>0&&!x.name.includes('(전회)')));
    const result=searchFuture({candidates,effects:rules,species:kinds,settings,format:'clan',limit:1,budget:1000000});
    assert.equal(result.approximate,false);
    const top=result.ranked[0];
    close(top.total,top.rows.reduce((sum,row)=>sum+row.final*row.raidWeight*row.attributeFactor,0));
    const platinum=candidates.find(x=>x.platinum);
    assert.equal(publicCandidates(species,rows,model,'t6',read('combat'),boss,{백신:70,데이터:170,바이러스:120}[boss]).find(x=>x.platinum).attributeFactor,
      {백신:0.7,데이터:1.7,바이러스:1.2}[boss]);
    const reference=new Set(top.rows.map(x=>x.id));
    const options={candidates,effects:rules,species:kinds,settings,format:'clan',limit:1,budget:1000000};
    const exchange=searchFuture({...options,reference}).ranked[0];
    assert.ok(exchange.rows.filter(x=>!reference.has(x.id)).length>=2 && exchange.total<=top.total);
    const forced=searchFuture({...options,required:platinum,baseline:top.total});
    assert.ok(forced.ranked[0].rows.some(x=>x.platinum) && forced.threshold>=0);
  }
});

test('육성 추천은 3% 이내에서 여러 자리를 바꾸고 일반체 수를 우선한다',()=>{
  const dealers=[110,109,108,107,106,105,104,80].map((attack,i)=>({
    id:String(i),speciesId:String(i),attack,role:'딜러',easyGrowth:i>=5
  }));
  const result=searchFuture({candidates:dealers,effects:[],species:kinds,settings,format:'raid',trackEasy:true});
  const best=result.ranked[0];
  const easy=easyGrowthAlternative(best,[result]);
  assert.deepEqual(easy.rows.filter(mon=>mon.easyGrowth).map(mon=>mon.id),['5','6']);
  assert.equal(easy.total,536);
  assert.equal(best.total,540);
});


test('크리티컬 장비 6세트는 해당 종류의 확률 5%p만 반영한다',()=>{
  close(gearCritMultiplier(true,true),1.4104/1.3724);
  assert.equal(gearCritMultiplier(true,false),1);
  assert.equal(gearCritMultiplier(false,true),1);
});

test('다양성 추천은 상위 10개 밖까지 검사하고 추천끼리 중복 한도를 지킨다',()=>{
  const candidates=Array.from({length:10},(_,i)=>({
    id:String(i),speciesId:String(i),attack:100-i,role:'딜러',easyGrowth:i>=5
  }));
  const request={candidates,effects:[],species:kinds,settings,format:'raid'};
  const standard=rankAlternatives(request,{});
  assert.equal(standard.scanned,252);
  assert.equal(standard.ranked.length,30);
  assert.equal(standard.ranked[0].total,489);
  const diverse=rankAlternatives(request,{retain:90,overlap:0});
  assert.deepEqual(diverse.ranked[0].rows.map(mon=>mon.id),['5','6','7','8','9']);
  assert.equal(diverse.ranked.length,1);
  const filtered=rankAlternatives(request,{include:['9'],exclude:['0'],minOrdinary:4,retain:0});
  assert.ok(filtered.bySpecies.find(([id])=>id==='9'));
  assert.ok(filtered.ranked.every(team=>team.rows.some(mon=>mon.id==='9')&&!team.rows.some(mon=>mon.id==='0')));
  assert.equal(rankAlternatives(request,{retain:100,overlap:0}).ranked.length,0);
});

test('최강 덱 탐색은 같은 점수의 서로 다른 편성을 모두 기록한다',()=>{
  const candidates=Array.from({length:6},(_,i)=>({
    id:String(i),speciesId:String(i),attack:100,role:'딜러'
  }));
  const result=searchFuture({candidates,effects:[],species:kinds,settings,format:'raid',limit:1,trackTies:true});
  assert.equal(result.ranked.length,1);
  assert.equal(result.ties.length,6);
  assert.ok(result.ties.every(team=>team.total===500));
});

test('태초 공격력 501로 제공된 17종 모두 해당 보스의 공용 후보에 들어간다',()=>{
  const standards=new Map(read('standard-attack').records.map(row=>[row.speciesId,row]));
  const combat=read('combat');
  const supplied=new Set(['d027','d066','d092','d096','d103','d121','d142','d156','d172',
    'd173','d176','d191','d205','d228','d257','d260','d278']);
  const eligible=Object.keys(bossAdvantage).flatMap(boss=>publicCandidates(species,standards,model,'s0',combat,boss));
  assert.deepEqual(new Set(eligible.filter(row=>row.base.origin===501&&row.base.method==='direct')
    .map(row=>row.speciesId)),supplied);
  const apollo=eligible.find(row=>row.speciesId==='d278');
  assert.equal(apollo.role,'딜러');
  assert.equal(apollo.attacks,combat.stages.초궁극체.maxActions);
});

test('궁극체로 확인된 황금무사몬과 헤라클레스캅테리몬이 해당 보스 후보에 들어간다',()=>{
  const standards=new Map(read('standard-attack').records.map(row=>[row.speciesId,row]));
  const combat=read('combat');
  for(const [name,boss,role] of [
    ['황금무사몬','데이터','딜러'],
    ['헤라클레스캅테리몬','바이러스','탱커']
  ]){
    assert.equal(species.find(mon=>mon.name===name).stage,'궁극체');
    const entry=publicCandidates(species,standards,model,'s0',combat,boss).find(mon=>mon.name===name);
    assert.equal(entry.role,role);
    assert.equal(entry.attacks,combat.stages.궁극체.maxActions);
  }
});

test('황금무사몬·쿼츠몬·아폴로몬 다크니스 모드는 장비 6세트 크리티컬 54%를 적용한다',()=>{
  const standards=new Map(read('standard-attack').records.map(row=>[row.speciesId,row]));
  const combat=read('combat');
  const normal=publicCandidates(species,standards,model,'s0',combat,'데이터',245,true);
  const mixed=publicCandidates(species,standards,model,'s0',combat,'데이터',245,true,true);
  assert.equal(normal.some(mon=>mon.speciesId==='d270'),false);
  assert.equal(mixed.some(mon=>mon.speciesId==='d114'),false);
  for(const id of ['d027','d082','d270','d277','d278']){
    const entry=mixed.find(mon=>mon.speciesId===id);
    close(entry.critFactor,gearCritMultiplier(true,true));
  }
  assert.equal(mixed.find(mon=>mon.speciesId==='d270').attributeFactor,1);
  for(const id of ['d238','d269','d064','d067','d051','d108','d117','d143','d192','d236']){
    assert.equal(mixed.find(mon=>mon.speciesId===id).critFactor,1);
  }
  assert.equal(species.find(mon=>mon.id==='d114').gearSet,'none');
});

test('동일 종은 허용 수까지 각 슬롯을 계산하고 배치효과는 한 번만 적용한다',()=>{
  const ids=['d191','d092','d173','d066','d278'];
  const pool=ids.map(speciesId=>({id:speciesId,speciesId,attack:100,role:'딜러'}));
  const locked=[{...pool[0],id:'fixed-1',attack:200},{...pool[0],id:'fixed-2',attack:150},
    {...pool[1],id:'fixed-3'},{...pool[1],id:'fixed-4'}];
  const request={candidates:pool,effects:rules,species:kinds,settings,format:'raid',locked};
  assert.equal(searchFuture({...request,maxCopies:1}).ranked.length,0);
  const result=searchFuture({...request,maxCopies:2});
  assert.equal(result.scanned,3);
  for(const team of result.ranked){
    const relevant=team.active.filter(effect=>effect.required.d191||effect.required.d092);
    assert.deepEqual(relevant.map(effect=>effect.value).sort(),[10,15,15]);
    assert.equal(team.rows.filter(row=>row.speciesId==='d191').length,2);
    assert.deepEqual(team.rows.slice(0,2).map(row=>row.attack),[200,150]);
  }
  const allLocked=searchFuture({...request,locked:[...locked,pool[2]],candidates:[],maxCopies:2});
  assert.equal(allLocked.ranked.length,1);
  const oneSpecies=searchFuture({...request,locked:[],candidates:[pool[0]],maxCopies:5});
  assert.equal(oneSpecies.ranked[0].rows.length,5);
});
