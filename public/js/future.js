import {el,hero,section,field,select,n,number,row,button,download} from './dom.js';
import {candidate,loadFuture,measure,roles,scoreFuture,stages} from './future-engine.js';
import {futureBackup,loadFutureState,restoreFutureBackup,saveFutureState,validateFuture} from './future-storage.js';

export function futurePage(data,getRaid,render){
  const kinds=new Map(data.species.map(s=>[s.id,s]));
  const catalog=data.species.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  let model, standards, state, stageList, ready, problem, message='', worker, job, results;
  let targets={format:'free',source:'all',include:'',exclude:'',extra:'',attribute:'',copies:1};
  const active=()=>location.hash==='#future';
  const refresh=()=>{if(active())render();};
  function store(edit,redraw=true){
    try{
      const next=structuredClone(state);
      edit(next);
      validateFuture(next,catalog,new Set(stageList.map(s=>s.id)));
      saveFutureState(next);
      state=next;
      if(worker){worker.terminate();worker=null;job=null;}
      results=null;
      message='';
    }catch(error){message=error.message;}
    if(redraw)refresh();
  }
  function load(){
    if(ready)return;
    ready=loadFuture(catalog).then(value=>{
      model=value.model;
      standards=new Map(value.document.records.map(r=>[r.speciesId,r]));
      stageList=stages(model);
      state=validateFuture(loadFutureState(),catalog,new Set(stageList.map(s=>s.id)));
    }).catch(error=>{problem=error.message;}).finally(refresh);
  }
  const options=()=>stageList.map(s=>[s.id,s.label]);
  const resolve=name=>catalog.find(s=>s.id===name||s.name===name||s.aliases.includes(name));
  function speciesInput(name,onChange,required=false){
    return el('input',{list:'future-species',value:name??'',placeholder:'디지몬 이름 또는 별칭',required,
      ...(onChange?{onchange:event=>onChange(event.target.value.trim())}:{})});
  }
  const namesList=()=>el('datalist',{id:'future-species'},catalog.flatMap(s=>[s.name,...s.aliases].map(value=>el('option',{value}))));
  const raid=()=>getRaid();
  const effects=()=>[...data.effects,...raid().settings.legacyEffects];
  const settings=()=>({...raid().settings,stacking:state.stacking});
  const owned=()=>new Set(raid().inventory.map(m=>m.speciesId));
  function make(id,stage,ownedFlag,key){
    return candidate(kinds.get(id),standards.get(id),state.plans[id],model,stage??state.plans[id]?.stage??state.stage,ownedFlag,key);
  }
  function resultTable(result){
    return el('div',{className:'scroll'},el('table',{},
      el('thead',{},el('tr',{},['디지몬','역할 · 보유','목표 육성','표준 공격력','배치효과 적용 후','추가 데미지 별도']
        .map(label=>el('th',{scope:'col'},label)))),
      el('tbody',{},result.rows.map(m=>el('tr',{},el('th',{scope:'row'},m.name),
        el('td',{},(m.role??'미확인')+' · '+(m.owned?'보유':'미보유')),
        el('td',{},m.stageLabel),el('td',{},m.attack===null?'미확인':n(m.attack)),
        el('td',{},m.final===null?'미확인':n(m.final)),el('td',{},n(m.flat)))))));
  }
  function showEffects(result){
    return el('details',{},el('summary',{},'발동 배치효과 '+result.active.length+'개'),
      el('ul',{},result.active.map(e=>el('li',{},e.name))));
  }
  function profile(id){
    const mon=make(id,undefined,owned().has(id));
    const calculated=mon.base;
    return el('details',{},el('summary',{},mon.name+' 성장 단계별 공격력'),
      el('p',{},calculated?((calculated.method==='reverse'?'역산 추정':'태초 9레벨 직접값')+
        (state.plans[id]?.origin?' · 개인 임시 입력':calculated.status?(' · '+({verified:'검증 완료',pending:'검증 대기',estimated:'추정'}[calculated.status])):'')+
        (mon.difference!==null?' · 공용 역산과 실측 차이 '+n(mon.difference):'')):'표준 공격력 미확인'),
      calculated?el('div',{className:'scroll'},el('table',{},el('tbody',{},stageList.map(s=>el('tr',{},
        el('th',{scope:'row'},s.label),el('td',{},n(s.id==='origin'?calculated.origin:calculated.eternal*s.factor))))))):null);
  }
  function editPlan(){
    const identity=speciesInput('',null,true);
    const mode=select([['direct','태초 9레벨 직접 입력'],['reverse','현재 공격력 역산']],'direct',value=>{
      direct.hidden=value==='reverse';
      reverse.hidden=value!=='reverse';
    });
    const origin=number(null),attack=number(null),gear=number(0),stars=number(0,{max:6,step:1}),
      transcend=number(0,{max:6,step:1}),level=number(20,{max:45,step:1});
    const direct=field('태초 9레벨 공격력',origin);
    const reverse=el('div',{className:'fields',hidden:true},field('현재 표시 공격력',attack),field('장비 보정값',gear),
      field('현재 강화돌파',stars),field('현재 초월',transcend),field('현재 레벨',level));
    const role=select([['','공용 역할 사용'],...roles.map(r=>[r,r])],'');
    const target=select([['','공통 목표 사용'],...options()],'');
    const output=el('output',{role:'status'});
    function read(){
      const species=resolve(identity.value.trim());
      if(!species)throw Error('공용 DB에서 디지몬 이름을 선택하세요.');
      const hasAttack=mode.value==='direct'?origin.value!=='':attack.value!=='';
      const value=hasAttack?measure({method:mode.value,origin:Number(origin.value),attack:Number(attack.value),
        gear:gear.value===''?NaN:Number(gear.value),stars:Number(stars.value),transcend:Number(transcend.value),
        level:Number(level.value)},model):null;
      return {species,value};
    }
    const preview=()=>{
      try{
        const {value}=read();
        output.textContent=value?'태초 '+n(value.origin)+' · 영원 20레벨 0성 '+n(value.eternal):'공용 공격력 사용';
      }catch(error){output.textContent=error.message;}
    };
    identity.addEventListener('input',()=>{
      const plan=state.plans[resolve(identity.value.trim())?.id];
      origin.value=plan?.origin??'';
      role.value=plan?.role??'';
      target.value=plan?.stage??'';
      output.textContent='';
    });
    return el('details',{},el('summary',{},'개인 임시 공격력 · 역할 · 개별 목표'),
      el('p',{},'역산은 괄호 안 장비 보정값이 표시 공격력에 포함된 고정 기여분이라는 전제입니다. 다른 계정 보정이 남을 수 있습니다. 임시 입력은 이 브라우저에만 저장됩니다.'),
      el('form',{className:'stack',onsubmit:event=>{
        event.preventDefault();
        try{
          const {species,value}=read();
          store(d=>{d.plans[species.id]={...(value?{origin:value.origin}:{}),...(role.value?{role:role.value}:{}),
            ...(target.value?{stage:target.value}:{})};});
        }catch(error){output.textContent=error.message;}
      }},el('div',{className:'fields'},field('디지몬 이름',identity),field('공격력 입력 방식',mode),direct,
        field('역할',role),field('개별 목표',target)),reverse,row(button('환산 미리 보기',preview),
          el('button',{type:'submit'},'개인 입력 저장')),output));
  }
  function manual(){
    const available=new Map();
    for(const mon of raid().inventory)available.set(mon.speciesId,(available.get(mon.speciesId)??0)+1);
    const team=state.slots.filter(Boolean).map(s=>{
      const remaining=available.get(s.speciesId)??0;
      if(remaining)available.set(s.speciesId,remaining-1);
      return make(s.speciesId,s.stage,remaining>0);
    });
    const result=scoreFuture(team,effects(),kinds,settings());
    const missing=result.rows.filter(m=>m.attack===null).map(m=>m.name);
    return {result,content:section(el('h2',{},'미래 덱 편성'),
      el('div',{className:'fields'},field('공통 목표 육성',select(options(),state.stage,value=>store(d=>{d.stage=value;}))),
        button('공통 목표를 모든 슬롯에 적용',()=>store(d=>{
          d.slots=d.slots.map(s=>s?{speciesId:s.speciesId,stage:d.stage}:null);
        })),field('배치효과 중첩',select([['add','합연산'],['multiply','곱연산']],state.stacking,value=>store(d=>{d.stacking=value;})))),
      el('ol',{className:'slots'},state.slots.map((slot,index)=>el('li',{},el('span',{className:'slot-number'},index+1),
        el('div',{className:'fields'},field('디지몬 '+(index+1),speciesInput(kinds.get(slot?.speciesId)?.name,name=>{
          const mon=resolve(name);
          if(name&&!mon){message='미등록 이름 · '+name;refresh();return;}
          store(d=>{d.slots[index]=mon?{speciesId:mon.id}:null;});
        })),slot?field('슬롯 목표',select([['','개별 또는 공통 목표 사용'],...options()],slot.stage??'',value=>store(d=>{
          d.slots[index]=value?{speciesId:slot.speciesId,stage:value}:{speciesId:slot.speciesId};
        }))):null)))),
      el('p',{},'표준 미래 덱 공격력 '+(result.total===null?'보류':n(result.total))+(result.estimated?' · 추정 데이터 포함':'')),
      missing.length?el('p',{},'공격력 미확인 · '+missing.join(', ')):null,
      result.rows.length?resultTable(result):null,showEffects(result),
      [...new Set(team.map(m=>m.speciesId))].map(profile))};
  }
  function names(value){
    return [...new Set(value.split(/[,\n]+/).map(s=>s.trim()).filter(Boolean).map(name=>{
      const match=resolve(name);
      if(!match)throw Error('미등록 이름 · '+name);
      return match.id;
    }))];
  }
  function pool(source,extra,omit){
    const raidState=raid(), available=owned(), skipped=[];
    const ownedRecords=raidState.inventory.filter(m=>kinds.has(m.speciesId)).map(m=>({id:m.id,speciesId:m.speciesId,owned:true}));
    const draw=source==='owned'?ownedRecords:source==='mixed'?
      [...ownedRecords,...extra.filter(id=>!available.has(id)).map(speciesId=>({id:speciesId,speciesId,owned:false}))]:
      catalog.flatMap(s=>Array.from({length:targets.copies},(_,copy)=>({id:s.id+'-'+copy,speciesId:s.id,owned:copy<ownedRecords.filter(m=>m.speciesId===s.id).length,copy})));
    const candidates=[];
    for(const item of draw){
      const mon=make(item.speciesId,undefined,item.owned,item.id);
      const reason=omit.includes(mon.speciesId)?'제외 지정':targets.attribute&&mon.attribute!==targets.attribute?'속성 필터':
        mon.attack===null?'공격력 미확인':targets.format!=='free'&&!mon.role?'역할 미확인':
        targets.format==='raid'&&mon.role!=='딜러'?'일반 레이드 역할 제한':'';
      if(reason)skipped.push(mon.name+' · '+reason);
      else candidates.push({...mon,copy:item.copy});
    }
    return {candidates,skipped:[...new Set(skipped)]};
  }
  function begin(){
    try{
      const required=names(targets.include),omit=names(targets.exclude),extra=targets.source==='mixed'?names(targets.extra):[];
      if(required.some(id=>omit.includes(id)))throw Error('필수 포함과 제외에 같은 종류가 있습니다.');
      const main=pool(targets.source,extra,omit), own=pool('owned',[],omit);
      if(required.some(id=>!main.candidates.some(x=>x.speciesId===id)))throw Error('필수 종류가 유효 후보에 없습니다.');
      const feed={effects:effects(),species:kinds,settings:settings(),format:targets.format,required};
      const run=(candidates,done)=>{
        worker=new Worker(new URL('./future-worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data:event})=>{
          if(event.type==='progress'){job={...job,...event};refresh();}
          if(event.type==='done'){worker.terminate();worker=null;done(event.result);}
          if(event.type==='error'){worker.terminate();worker=null;job=null;message=event.message;refresh();}
        };
        worker.onerror=()=>{worker?.terminate();worker=null;job=null;message='탐색기를 실행할 수 없습니다.';refresh();};
        worker.postMessage({...feed,candidates});
      };
      results=null;message='';job={label:'선택 후보',scanned:0};
      run(main.candidates,result=>{
        if(targets.source==='owned'){results={result,owned:result,skipped:main.skipped};job=null;refresh();return;}
        job={label:'보유 후보 비교',scanned:0};
        refresh();
        run(own.candidates,ownedResult=>{
          results={result,owned:ownedResult,skipped:main.skipped};job=null;refresh();
        });
      });
    }catch(error){message=error.message;}
    refresh();
  }
  function search(current){
    const selectTarget=(key,label,items)=>field(label,select(items,targets[key],value=>{targets[key]=value;results=null;refresh();},{disabled:Boolean(worker)}));
    const textTarget=(key,label)=>field(label,el('input',{value:targets[key],placeholder:'이름을 쉼표로 구분',disabled:Boolean(worker),
      oninput:event=>{targets[key]=event.target.value;}}));
    const result=results?.result;
    const top=result?.ranked[0]?.total;
    const bestOwned=results?.owned.ranked[0];
    return section(el('h2',{},'최적 덱 탐색'),
      el('div',{className:'fields'},
        selectTarget('format','편성 유형',[['clan','클랜 레이드 · 딜러 3 / 탱커 1 / 힐러 1'],['raid','일반 레이드 · 딜러 5'],['free','자유 편성']]),
        selectTarget('source','탐색 대상',[['owned','현재 보유만'],['mixed','보유와 지정 미보유 후보'],['all','공용 DB 전체']]),
        selectTarget('attribute','속성 필터',[['','혼합 속성 허용'],...['백신','데이터','바이러스','프리'].map(x=>[x,x])]),
        targets.source==='all'?field('종류당 최대 편성 수량',number(targets.copies,{min:1,max:5,step:1,disabled:Boolean(worker),
          onchange:event=>{targets.copies=Math.max(1,Math.min(5,Math.trunc(Number(event.target.value))||1));}})):null,
        textTarget('include','필수 포함'),textTarget('exclude','제외'),
        targets.source==='mixed'?textTarget('extra','미보유 후보'):null),
      row(button('탐색 시작',begin,{disabled:Boolean(worker),className:'primary'}),
        worker?button('취소',()=>{worker.terminate();worker=null;job=null;message='탐색을 취소했습니다.';refresh();}):null),
      job?el('div',{},el('progress',{max:Math.min(job.upper||75000,75000),...(job.scanned?{value:job.scanned}:{})}),
        el('p',{role:'status'},job.label+' · '+n(job.scanned)+'조합 확인'+(job.upper?' · 최대 '+n(job.upper)+'조합 이하':''))):null,
      result?el('p',{},(result.approximate?'근사 탐색':'완전 탐색')+' · 등록된 유효 후보 기준 · '+n(result.scanned)+'조합 검사'):null,
      result&&!result.ranked.length?el('p',{},'조건을 만족하는 5인 덱을 찾지 못했습니다.'):null,
      results?el('p',{},'보유 후보 1위 '+(results.owned.ranked.length?n(results.owned.ranked[0].total):'조건 충족 덱 없음')+' · '+(results.owned.approximate?'근사 탐색':'완전 탐색')+
        (top&&results.owned.ranked[0]?.total?' · 선택 후보 1위와 '+n((top/results.owned.ranked[0].total-1)*100)+'% 차이':'')):null,
      bestOwned&&results.owned!==result?el('details',{},el('summary',{},'보유 후보 1위 편성'),
        resultTable(bestOwned),showEffects(bestOwned)):null,
      results?.skipped.length?el('details',{},el('summary',{},'탐색 제외 '+results.skipped.length+'종'),el('ul',{},results.skipped.map(x=>el('li',{},x)))):null,
      result?.ranked.map((item,i)=>el('details',{},el('summary',{},(i+1)+'위 · '+n(item.total)+(item.estimated?' · 추정 데이터 포함':'')+
        ' · '+item.rows.map(m=>m.name).join(', ')),
        el('p',{},'1위 대비 '+n(item.total/top*100)+'%'+(current?' · 현재 덱 대비 '+n((item.total/current-1)*100)+'%':'')),
        resultTable(item),showEffects(item),button('이 편성 불러오기',()=>store(d=>{
          d.slots=item.rows.map(m=>({speciesId:m.speciesId,stage:m.stage}));
        })))));
  }
  function presets(){
    return el('details',{},el('summary',{},'미래 덱 프리셋 · 백업'),
      row(button('현재 미래 덱 저장',()=>{
        const name=prompt('미래 덱 이름')?.trim();
        if(name)store(d=>{d.presets.push({name,id:crypto.randomUUID(),slots:structuredClone(d.slots),stage:d.stage,stacking:d.stacking});});
      }),button('미래 덱 JSON 백업',()=>download('soulchaser-future.json',futureBackup(state)))),
      state.presets.map(p=>row(el('span',{},p.name),button('불러오기',()=>store(d=>{
        d.slots=structuredClone(p.slots);
        if(p.stage)d.stage=p.stage;
        if(p.stacking)d.stacking=p.stacking;
      })),button('삭제',()=>{if(confirm(p.name+'을 삭제할까요?'))store(d=>{d.presets=d.presets.filter(x=>x.id!==p.id);});}))),
      field('미래 덱 JSON 복원',el('input',{type:'file',accept:'.json',onchange:async event=>{
        try{
          const file=event.target.files[0];
          if(!file)return;
          const incoming=restoreFutureBackup(JSON.parse(await file.text()),catalog,new Set(stageList.map(s=>s.id)));
          if(!confirm('현재 미래 덱과 임시 입력을 백업 내용으로 교체할까요?'))return;
          store(d=>Object.assign(d,incoming));
        }catch(error){message=error.message;refresh();}
      }})));
  }
  return ()=>{
    load();
    if(problem)return [hero('미래 육성 덱',problem)];
    if(!state)return [hero('미래 육성 덱','성장 모델을 불러오는 중입니다.')];
    const deck=manual();
    return [hero('미래 육성 덱','표준 공격력과 목표 육성, 배치효과로 미래 덱을 비교합니다.'),
      el('div',{className:'stack'},namesList(),
        message?el('p',{role:'status'},message):null,
        el('p',{},'태초 → 영원 '+n(model.eternalFactor)+'배는 관찰 추정값입니다. 지원 범위는 영원 20레벨과 초월 완료 단계입니다.'),
        deck.content,section(editPlan()),section(presets()),search(deck.result.total))];
  };
}
