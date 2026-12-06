import {el,hero,section,field,select,n,row,button} from './dom.js';
import {candidate,loadFuture,stages} from './future-engine.js';
import {loadFutureState,saveFutureState} from './future-storage.js';

const formats=[['clan','클랜 레이드','딜러 3 · 탱커 1 · 힐러 1'],['raid','일반 레이드','딜러 5'],['free','자유 편성','역할 무관']];
const unknownReason=entry=>[entry.attack===null?'공격력 미등록':null,!entry.role?'역할 미등록':null].filter(Boolean).join(' · ');

export function futurePage(data,getRaid,render){
  const kinds=new Map(data.species.map(s=>[s.id,s]));
  const catalog=data.species.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  let model, standards, candidates, stageList, ready, problem, message='', worker, progress, result;
  let bulkStage='t6',format='clan',stacking;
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
      ? candidate(kinds.get(item.speciesId),standards.get(item.speciesId),model,item.stage,String(i)) : null);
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
            update(candidates.map((c,index)=>index===i?{...c,speciesId:species?.id??null}:c));
          }})),
        field('목표 육성 '+(i+1),select(options(),item.stage,value=>update(candidates.map((c,index)=>index===i?{...c,stage:value}:c)),{'aria-label':'목표 육성 '+(i+1)})),
        button('삭제',()=>update(candidates.filter((_,index)=>index!==i)),{'aria-label':'후보 '+(i+1)+' 삭제'}),
        entry?el('small',{className:'future-candidate-info'},unknownReason(entry)||
          entry.role+' · '+n(entry.attack)+(entry.estimated?' · 추정':''),
          entry.difference===null?null:' · 태초 환산값 차이 '+n(entry.difference)):null);
    }));
  }
  function resultTable(item){
    return el('div',{className:'scroll'},el('table',{},
      el('thead',{},el('tr',{},['디지몬','역할','목표 육성','배치효과 적용 전','배치효과 적용 후']
        .map(label=>el('th',{scope:'col'},label)))),
      el('tbody',{},item.rows.map(m=>el('tr',{},el('th',{scope:'row'},m.name),el('td',{},m.role),
        el('td',{},m.stageLabel),el('td',{},n(m.attack)),el('td',{},n(m.final)))))));
  }
  function begin(){
    cancel();
    result=null;
    const candidates=entries().filter(m=>m&&!unknownReason(m));
    if(candidates.length<5){message='공격력과 역할이 등록된 후보를 5마리 이상 추가하세요.';refresh();return;}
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
        else message=event.message;
        refresh();
      };
      instance.onerror=()=>{
        if(worker!==instance)return;
        cancel();message='탐색기를 실행할 수 없습니다.';refresh();
      };
      const settings={...getRaid().settings,stacking};
      instance.postMessage({candidates,effects:data.effects,species:kinds,settings,format,limit:10});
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
  return ()=>{
    load();
    if(problem)return [hero('미래 최적 덱',problem)];
    if(!candidates)return [hero('미래 최적 덱','공용 데이터를 불러오는 중입니다.')];
    const items=entries();
    const unknown=items.filter(entry=>entry&&unknownReason(entry)).length;
    return [hero('미래 최적 덱','후보와 목표 육성을 선택해 표준 공격력이 높은 5인 덱을 찾습니다.'),
      el('div',{className:'stack'},namesList(),
        section(el('h2',{},'디지몬 후보'),
          row(field('일괄 목표 육성',select(options(),bulkStage,value=>{bulkStage=value;})),
            button('전체 적용',()=>update(candidates.map(item=>({...item,stage:bulkStage}))))),
          candidateRows(items),
          button('+ 디지몬 추가',()=>update([...candidates,{speciesId:null,stage:bulkStage}])),
          unknown?el('p',{},'공격력 또는 역할이 미등록인 후보 '+unknown+'마리는 탐색에서 제외됩니다.'):null),
        section(el('fieldset',{className:'future-formats'},el('legend',{},'레이드 유형'),
          el('div',{className:'future-format-grid'},formats.map(([value,label,description])=>el('label',{className:'future-format-choice'},
            el('input',{type:'radio',name:'future-format',value,checked:format===value,
              onchange:()=>{format=value;cancel();result=null;refresh();}}),
            el('span',{},el('strong',{},label),el('small',{},description)))))),
          field('배치효과 중첩',select([['add','합연산'],['multiply','곱연산']],stacking,value=>{stacking=value;cancel();result=null;refresh();})),
          row(button('탐색 시작',begin,{className:'primary',disabled:Boolean(worker)}),
            worker?button('취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();}):null),
          progress?el('p',{role:'status'},n(progress.scanned)+'조합 확인 중'):null,
          message?el('p',{role:'status'},message):null),
        output())];
  };
}
