import {el,hero,section,field,select,n,row,button,number} from './dom.js';
import {bossAdvantage,candidate,easyGrowthLoss,loadFuture,measure,platinumEnhancement,publicCandidates,roles,stages} from './future-engine.js';
import {loadFutureState,saveFutureState} from './future-storage.js';

const formats=[['clan','클랜 레이드','딜러 3 · 탱커 1 · 힐러 1'],['raid','일반 레이드','딜러 5'],['free','자유 편성','역할 무관']];
const unknownReason=entry=>[entry.attack===null?'공격력 미등록':null,!entry.role?'역할 미등록':null].filter(Boolean).join(' · ');

export function futurePage(data,getRaid,render){
  const kinds=new Map(data.species.map(s=>[s.id,s]));
  const catalog=data.species.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  let model, standards, candidates, stageList, ready, problem, message='', worker, progress, result;
  const comparisonStage='s0';
  const platinumPercent={...platinumEnhancement[20]};
  let gearCrit=false,format='clan',stacking,publicResults,runType;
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
      ? candidate(kinds.get(item.speciesId),item.privateRecord??standards.get(item.speciesId),model,comparisonStage,String(i)) : null);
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
      el('thead',{},el('tr',{},['디지몬','역할','배치효과 적용 전','배치효과 적용 후',...(timed?['120초 공격 횟수','120초 공격 지표']:[])]
        .map(label=>el('th',{scope:'col'},label)))),
      el('tbody',{},item.rows.map(m=>el('tr',{},el('th',{scope:'row'},m.name),el('td',{},m.role),
        el('td',{},n(m.attack)),el('td',{},n(m.final)),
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
        candidates:publicCandidates(catalog,standards,model,comparisonStage,data.combat,boss,platinumPercent[boss],gearCrit)}));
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
  function publicTeam(team){
    return el('ul',{className:'boss-team'},team.rows.map(mon=>el('li',{},mon.name)));
  }
  function publicFormat(boss,entry){
    const basic=entry.format==='raid';
    const {best,platinum,threshold,exchange,easy,featured,swap,rageSwap}=entry;
    const difference=team=>{
      const delta=(team.total/best.total-1)*100;
      return '최고 덱 대비 '+n(Math.abs(delta))+'% '+(delta<-1e-9?'낮음':delta>1e-9?'높음':'차이');
    };
    const summary=(label,team,open=false)=>team?el('details',{open},el('summary',{},label+' · '+difference(team)),publicTeam(team)):
      el('p',{},label+' · 역할 조건을 충족하는 덱이 없습니다.');
    const swapLine=change=>el('p',{},change.outgoing.name+' → '+change.incoming.name+' · '+difference(change));
    const first=featured.find(item=>item.label==='오메가몬 alter-S 포함');
    const rage=featured.find(item=>item.label==='벨페몬:레이지모드 포함')?.team;
    return section(el('h4',{},boss+' '+(basic?'기본 레이드':'클랜 레이드')),
      el('small',{},basic?'딜러 5':'딜러 3 · 탱커 1 · 힐러 1'),
      entry.approximate?el('p',{},'근사 탐색 결과'):null,
      first?.team?summary(first.label,first.team,true):null,
      best?el('div',{className:'boss-best'},el('strong',{},'최고 점수 덱'),
        el('p',{},'120초 공격 지표 '+n(best.total)),publicTeam(best)):el('p',{},'역할 조건을 충족하는 덱이 없습니다.'),
      best?featured.filter(item=>item!==first).map(item=>summary(item.label,item.team)):null,
      rageSwap?el('details',{open:true},el('summary',{},'지드밀레니엄몬·밀레니엄몬 유지 · 벨페몬만 교체'),
        swapLine(rageSwap),el('p',{},'벨페몬 편성 덱 대비 '+n((rageSwap.total/rage.total-1)*100)+'% 변화'),publicTeam(rageSwap)):null,
      platinum?el('details',{open:true},el('summary',{},'플래티나워매몬 교체 기준'),
        el('p',{},'현재 속성 배율 '+n(platinumPercent[boss])+'%'+(best?' · '+difference(platinum):'')),
        threshold==null?null:el('p',{},'미편성 최고 덱과 같아지는 배율 약 '+n(threshold*100)+'%. 이보다 높으면 편성 덱이 앞섭니다.'),
        publicTeam(platinum)):null,
      best?el('details',{open:Boolean(easy)},el('summary',{},'육성 쉬운 일반체 추천'),
        easy?[el('p',{},'일반체 '+best.rows.filter(mon=>mon.easyGrowth).length+' → '+easy.rows.filter(mon=>mon.easyGrowth).length+
          '마리 · '+difference(easy)),publicTeam(easy)]
        :el('p',{},'최고 덱과 '+n(easyGrowthLoss*100)+'% 이내에서 일반체 수를 늘릴 수 있는 편성이 없습니다.')):null,
      swap?el('details',{},el('summary',{},'한 자리 교체'),swapLine(swap)):null,
      best?exchange?summary('겹치는 디지몬 없는 대체 덱',exchange):
        el('p',{},'역할 조건을 충족하는 비중복 대체 덱이 없습니다.'):null);
  }
  function publicSection(){
    return section(el('h2',{},'공용 후보 · 보스별 추천 덱'),
      el('p',{},'유리 속성 배율은 245%로 가정합니다. 공용 추천에서 프리종과 전회체는 제외합니다. 120초 지표는 추정 공격 횟수를 사용합니다.'),
      el('small',{},'최고 덱보다 '+n(easyGrowthLoss*100)+'% 이내로 낮다면 일반체를 더 많이 넣을 수 있는 덱을 추천합니다.'),
      el('div',{className:'fields'},Object.keys(bossAdvantage).map(boss=>field(
        boss+' 보스 · 플래티나워매몬 속성 배율 (%)',
        number(platinumPercent[boss],{min:0,max:10000,step:'any',onchange:event=>{
          const value=event.target.valueAsNumber;
          if(!event.target.validity.valid||!Number.isFinite(value)){event.target.value=platinumPercent[boss];return;}
          cancel();platinumPercent[boss]=value;publicResults=null;refresh();
        }})))),
      el('small',{},'강화 참고치 (백신 / 바이러스 / 데이터 보스 순) · 10강 70 / 120 / 170%, 15강 80 / 135 / 195%, 20강 95 / 160 / 245%'),
      el('label',{className:'check'},el('input',{type:'checkbox',checked:gearCrit,onchange:event=>{
        cancel();gearCrit=event.target.checked;publicResults=null;refresh();
      }}),'크리티컬 장비 6세트 반영 (49% → 54%)'),
      el('small',{},'크리티컬 데미지 176%를 가정해 장비 세트의 추가 기대값만 반영합니다.'),
      row(button('보스별 추천 덱 찾기',()=>begin(true),{className:'primary',disabled:Boolean(worker)})),
      runType==='public'&&worker?row(el('p',{role:'status'},(progress?.boss??'공용 후보')+' · '+n(progress?.scanned??0)+'조합 확인 중'),
        button('공용 탐색 취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();})):null,
      runType==='public'&&message?el('p',{role:'status'},message):null,
      publicResults?.map(entry=>el('div',{},
        el('h3',{},entry.boss+' 보스 · '+bossAdvantage[entry.boss]+'종 우세'),
        el('div',{className:'boss-comparison'},entry.formats.map(result=>publicFormat(entry.boss,result))))));
  }
  return ()=>{
    load();
    if(problem)return [hero('미래 최적 덱',problem)];
    if(!candidates)return [hero('미래 최적 덱','공용 데이터를 불러오는 중입니다.')];
    const items=entries();
    const unknown=items.filter(entry=>entry&&unknownReason(entry)).length;
    return [hero('미래 최적 덱','같은 육성 기준에서 5인 덱을 비교합니다.'),
      el('div',{className:'stack'},namesList(),
        section(el('h2',{},'내 디지몬 후보'),
          candidateRows(items),
          button('+ 디지몬 추가',()=>update([...candidates,{speciesId:null,stage:comparisonStage}])),
          unknown?el('p',{},'공격력 또는 역할이 미등록인 후보 '+unknown+'마리는 탐색에서 제외됩니다.'):null),
        section(el('fieldset',{className:'future-formats'},el('legend',{},'레이드 유형'),
          el('div',{className:'future-format-grid'},formats.map(([value,label,description])=>el('label',{className:'future-format-choice'},
            el('input',{type:'radio',name:'future-format',value,checked:format===value,
              onchange:()=>{format=value;if(runType==='personal')cancel();result=null;refresh();}}),
            el('span',{},el('strong',{},label),el('small',{},description)))))),
          field('배치효과 중첩',select([['add','합연산'],['multiply','곱연산']],stacking,value=>{stacking=value;cancel();result=null;publicResults=null;refresh();})),
          row(button('탐색 시작',()=>begin(),{className:'primary',disabled:Boolean(worker)}),
            worker&&runType==='personal'?button('취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();}):null),
          progress&&runType==='personal'?el('p',{role:'status'},n(progress.scanned)+'조합 확인 중'):null,
          message&&runType!=='public'?el('p',{role:'status'},message):null),
        output(),publicSection())];
  };
}
