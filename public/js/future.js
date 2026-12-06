import {el,hero,section,field,select,n,row,button,number} from './dom.js';
import {bossAdvantage,candidate,loadFuture,measure,publicCandidates,roles,stages} from './future-engine.js';
import {loadFutureState,saveFutureState} from './future-storage.js';

const formats=[['clan','클랜 레이드','딜러 3 · 탱커 1 · 힐러 1'],['raid','일반 레이드','딜러 5'],['free','자유 편성','역할 무관']];
const unknownReason=entry=>[entry.attack===null?'공격력 미등록':null,!entry.role?'역할 미등록':null].filter(Boolean).join(' · ');

export function futurePage(data,getRaid,render){
  const kinds=new Map(data.species.map(s=>[s.id,s]));
  const catalog=data.species.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  let model, standards, candidates, stageList, ready, problem, message='', worker, progress, result;
  let bulkStage='t6',publicStage='t6',format='clan',stacking,publicResults,runType;
  const refresh=()=>{if(location.hash==='#future')render();};
  function cancel(){
    worker?.terminate();
    worker=null;
    progress=null;
  }
  function update(next){
    try{
      saveFutureState(next);
      candidates=next;
      cancel();
      result=null;
      message='';
    }catch(error){message=error.message;}
    refresh();
  }
  function load(){
    if(ready)return;
    ready=loadFuture(catalog).then(value=>{
      model=value.model;
      standards=new Map(value.document.records.map(r=>[r.speciesId,r]));
      stageList=stages(model);
      candidates=loadFutureState(new Set(stageList.map(s=>s.id)),new Set(kinds.keys()));
      stacking=getRaid().settings.stacking;
    }).catch(error=>{problem=error.message;}).finally(refresh);
  }
  const options=()=>stageList.map(s=>[s.id,s.label]);
  function pick(name){
    const exact=kinds.get(name)??catalog.find(s=>s.name===name);
    const aliases=catalog.filter(s=>s.aliases.includes(name));
    return exact??(aliases.length===1?aliases[0]:null);
  }
  const namesList=()=>el('datalist',{id:'future-species'},catalog.flatMap(s=>[s.name,...s.aliases].map(value=>el('option',{value}))));
  function entries(){
    return candidates.map((item,i)=>item.speciesId
      ? candidate(kinds.get(item.speciesId),item.privateRecord??standards.get(item.speciesId),model,item.stage,String(i)) : null);
  }

  function privateEstimate(item,index){
    const record=item.privateRecord;
    const known=standards.get(item.speciesId);
    const existing=getRaid().inventory.filter(mon=>mon.speciesId===item.speciesId);
    const fromRoster=existing.length?select([['','직접 입력'],...existing.map(mon=>[mon.id,(mon.alias||'보유 개체')+' · '+n(mon.atk)])],
      '',id=>{if(id)attack.value=existing.find(mon=>mon.id===id).atk;}):null;
    const attack=number(record?.reverse?.attack,{required:true});
    const gear=number(record?.reverse?.gear,{required:true,placeholder:'장비 보정이 없으면 0'});
    const stage=select([['','현재 단계 선택'],...options().filter(([id])=>id!=='origin')],
      record?.reverse?stageList.find(s=>s.level===record.reverse.level&&s.stars===record.reverse.stars&&s.transcend===record.reverse.transcend)?.id:'',null,{'aria-label':'현재 육성 단계'});
    const role=select([['','역할 선택'],...roles.map(role=>[role,role])],record?.role??known?.role??'',null,{'aria-label':'역할'});
    const error=el('p',{role:'status'});
    return el('details',{className:'future-candidate-info'},el('summary',{},record?'개인 역산값 수정':'현재 공격력으로 개인 역산'),
      el('form',{className:'stack',onsubmit:event=>{
        event.preventDefault();
        try{
          const current=stageList.find(s=>s.id===stage.value && s.id!=='origin');
          if(!current||!role.value)throw Error('현재 단계와 역할을 선택하세요.');
          const reverse={attack:Number(attack.value),gear:Number(gear.value),stars:current.stars,
            transcend:current.transcend,level:current.level};
          measure({...reverse,method:'reverse'},model);
          update(candidates.map((row,i)=>i===index?{...row,privateRecord:{role:role.value,status:'estimated',reverse}}:row));
        }catch(problem){error.textContent=problem.message;}
      }},
      el('div',{className:'fields'},fromRoster?field('보관함 공격력 가져오기',fromRoster):null,
        field('현재 표시 공격력',attack),field('괄호 안 장비 보정',gear),field('현재 육성 단계',stage),field('역할',role)),
      row(el('button',{type:'submit'},'개인 역산 저장'),
        record?button('개인 역산값 지우기',()=>update(candidates.map((row,i)=>i===index?{speciesId:row.speciesId,stage:row.stage}:row))):null),error));
  }
  function candidateRows(items){
    return el('ol',{className:'future-candidates'},candidates.map((item,i)=>{
      const entry=items[i];
      return el('li',{className:'future-candidate'},
        field('디지몬 후보 '+(i+1),el('input',{list:'future-species',value:entry?.name??'',placeholder:'이름 검색',
          onchange:event=>{
            const name=event.target.value.trim();
            const species=pick(name);
            if(name&&!species){message='디지몬 이름을 확인하세요 · '+name;refresh();return;}
            update(candidates.map((c,index)=>index===i?{speciesId:species?.id??null,stage:c.stage}:c));
          }})),
        field('목표 육성 '+(i+1),select(options(),item.stage,value=>update(candidates.map((c,index)=>index===i?{...c,stage:value}:c)),{'aria-label':'목표 육성 '+(i+1)})),
        button('삭제',()=>update(candidates.filter((_,index)=>index!==i)),{'aria-label':'후보 '+(i+1)+' 삭제'}),
        entry?el('small',{className:'future-candidate-info'},unknownReason(entry)||
          entry.role+' · '+n(entry.attack)+(entry.estimated?' · 추정':''),
          entry.base?' · 태초 9레벨 '+n(entry.base.origin)+(entry.base.method==='reverse'?' (역산 추정)':' (기준값)'):null,
          entry.difference===null?null:' · 태초 환산값 차이 '+n(entry.difference),
          standards.get(item.speciesId)?.note?' · '+standards.get(item.speciesId).note:null):null,
        entry&&(unknownReason(entry)||item.privateRecord)?privateEstimate(item,i):null);
    }));
  }
  function resultTable(item,timed=false){
    return el('div',{className:'scroll'},el('table',{},
      el('thead',{},el('tr',{},['디지몬','역할','목표 육성','배치효과 적용 전','배치효과 적용 후',...(timed?['120초 공격 횟수','120초 공격 지표']:[])]
        .map(label=>el('th',{scope:'col'},label)))),
      el('tbody',{},item.rows.map(m=>el('tr',{},el('th',{scope:'row'},m.name),el('td',{},m.role),
        el('td',{},m.stageLabel),el('td',{},n(m.attack)),el('td',{},n(m.final)),
        timed?[el('td',{},n(m.attacks)),el('td',{},n(m.raidIndex))]:null)))));
  }
  function begin(isPublic=false){
    cancel();
    runType=isPublic?'public':'personal';
    if(isPublic)publicResults=null;
    else result=null;
    const candidates=isPublic?[]:entries().filter(m=>m&&!unknownReason(m));
    if(!isPublic&&candidates.length<5){message='공격력과 역할이 등록된 후보를 5마리 이상 추가하세요.';refresh();return;}
    message='';
    try{
      const instance=new Worker(new URL('./future-worker.js',import.meta.url),{type:'module'});
      worker=instance;
      progress={scanned:0};
      instance.onmessage=({data:event})=>{
        if(worker!==instance)return;
        if(event.type==='progress'){progress=event;refresh();return;}
        cancel();
        if(event.type==='done')result=event.result;
        else if(event.type==='publicDone')publicResults=event.results;
        else message=event.message;
        refresh();
      };
      instance.onerror=()=>{
        if(worker!==instance)return;
        cancel();message='탐색기를 실행할 수 없습니다.';refresh();
      };
      const settings={...getRaid().settings,stacking};
      const request={candidates,effects:data.effects,species:kinds,settings,format,limit:10};
      if(isPublic)request.bosses=Object.keys(bossAdvantage).map(boss=>({boss,
        candidates:publicCandidates(catalog,standards,model,publicStage,data.combat,boss)}));
      instance.postMessage(request);
    }catch(error){cancel();message=error.message;}
    refresh();
  }
  function output(){
    if(!result)return null;
    const top=result.ranked[0]?.total;
    return section(el('h2',{},'탐색 결과'),
      el('p',{},(result.approximate?'근사 탐색':'완전 탐색')+' · '+n(result.scanned)+'조합 · 등록된 선택 후보 기준'),
      !top?el('p',{},'조건을 만족하는 5인 덱이 없습니다.'):null,
      result.ranked.map((item,i)=>el('details',{open:i===0},el('summary',{},(i+1)+'위 · 최종 공격력 '+n(item.total)+
        ' · 1위 대비 '+n(item.total/top*100)+'%'+(item.estimated?' · 추정 데이터 포함':'')+' · '+item.rows.map(m=>m.name).join(', ')),
        resultTable(item),
        el('p',{},'발동 배치효과'),
        item.active.some(effect=>effect.kind==='percent')?el('ul',{},item.active.filter(effect=>effect.kind==='percent').map(effect=>el('li',{},effect.name)))
          :el('p',{},'발동한 퍼센트 배치효과가 없습니다.'))));
  }
  function publicSection(){
    return section(el('h2',{},'공용 후보 · 보스별 추천 덱'),
      el('p',{},'백신 보스에는 데이터, 바이러스 보스에는 백신, 데이터 보스에는 바이러스 후보를 사용합니다. 첨부 자료에는 전회체가 없어 공용 추천에 포함하지 않았으며, 프리종은 공용 추천에서 제외했습니다.'),
      el('small',{},'태초 9레벨 ↔ 영원 20레벨은 39.2배 추정치입니다. 현재는 기존 레이드 단계별 추정 공격 횟수로 120초 지표를 계산합니다. 실제 공격시간과 새 후보가 등록되면 순위가 달라질 수 있습니다. 위 레이드 유형과 배치효과 중첩 설정을 사용합니다.'),
      row(field('공용 추천 목표 육성',select(options(),publicStage,value=>{publicStage=value;publicResults=null;refresh();})),
        button('보스별 추천 덱 찾기',()=>begin(true),{className:'primary',disabled:Boolean(worker)})),
      runType==='public'&&worker?row(el('p',{role:'status'},(progress?.boss??'공용 후보')+' · '+n(progress?.scanned??0)+'조합 확인 중'),
        button('공용 탐색 취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();})):null,
      runType==='public'&&message?el('p',{role:'status'},message):null,
      publicResults?.map(entry=>{
        const best=entry.ranked[0];
        return section(el('h3',{},entry.boss+' 보스 · '+bossAdvantage[entry.boss]+'종'),
          el('small',{},'유효 후보 '+entry.candidateCount+'종 · '+(entry.approximate?'근사':'완전')+' 탐색'),
          best?el('p',{},'120초 공격 지표 '+n(best.total)):el('p',{},'선택한 역할 조건의 5인 덱을 구성할 수 없습니다.'),
          best?resultTable(best,true):null,
          best?.active.length?el('ul',{},best.active.map(effect=>el('li',{},effect.name))):null,
          entry.alternatives.length?el('details',{},el('summary',{},'교환 가능한 디지몬 '+entry.alternatives.length+'종'),
            el('ul',{},entry.alternatives.map(({incoming,outgoing,total})=>el('li',{},
              incoming.name+' ↔ '+outgoing.name+' · 120초 '+n(total)+' · 추천 덱 대비 '+n(total/best.total*100)+'%')))):null);
      }));
  }
  return ()=>{
    load();
    if(problem)return [hero('미래 최적 덱',problem)];
    if(!candidates)return [hero('미래 최적 덱','공용 데이터를 불러오는 중입니다.')];
    const items=entries();
    const unknown=items.filter(entry=>entry&&unknownReason(entry)).length;
    return [hero('미래 최적 덱','후보와 목표 육성을 선택해 표준 공격력이 높은 5인 덱을 찾습니다.'),
      el('div',{className:'stack'},namesList(),
        section(el('h2',{},'내 디지몬 후보'),
          row(field('일괄 목표 육성',select(options(),bulkStage,value=>{bulkStage=value;})),
            button('전체 적용',()=>update(candidates.map(item=>({...item,stage:bulkStage}))))),
          candidateRows(items),
          button('+ 디지몬 추가',()=>update([...candidates,{speciesId:null,stage:bulkStage}])),
          unknown?el('p',{},'공격력 또는 역할이 미등록인 후보 '+unknown+'마리는 탐색에서 제외됩니다.'):null),
        section(el('fieldset',{className:'future-formats'},el('legend',{},'레이드 유형'),
          el('div',{className:'future-format-grid'},formats.map(([value,label,description])=>el('label',{className:'future-format-choice'},
            el('input',{type:'radio',name:'future-format',value,checked:format===value,
              onchange:()=>{format=value;cancel();result=null;publicResults=null;refresh();}}),
            el('span',{},el('strong',{},label),el('small',{},description)))))),
          field('배치효과 중첩',select([['add','합연산'],['multiply','곱연산']],stacking,value=>{stacking=value;cancel();result=null;publicResults=null;refresh();})),
          row(button('탐색 시작',()=>begin(),{className:'primary',disabled:Boolean(worker)}),
            worker&&runType==='personal'?button('취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();}):null),
          progress&&runType==='personal'?el('p',{role:'status'},n(progress.scanned)+'조합 확인 중'):null,
          message&&runType!=='public'?el('p',{role:'status'},message):null),
        output(),publicSection())];
  };
}
