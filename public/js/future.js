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
  let diversityResult,deckQuery='';
  const diversity={boss:'데이터',format:'raid',retain:90,overlap:4,limit:30,minOrdinary:0,maxOrdinary:5,mixed:false,include:'',exclude:''};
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
    runType=isPublic==='diversity'?'diversity':isPublic?'public':'personal';
    if(runType==='diversity')diversityResult=null;
    else if(isPublic)publicResults=null;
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
        else if(event.type==='diversityDone')diversityResult=event.result;
        else message=event.message;
        refresh();
      };
      instance.onerror=()=>{
        if(worker!==instance)return;
        cancel();message='탐색기를 실행할 수 없습니다.';refresh();
      };
      const settings={...getRaid().settings,stacking};
      const request={candidates,effects:data.effects,species:kinds,settings,format,limit:10};
      if(runType==='diversity'){
        const {boss,mixed,minOrdinary,maxOrdinary}=diversity;
        if(minOrdinary>maxOrdinary)throw Error('일반체 최소 수량은 최대 수량 이하여야 합니다.');
        const ids=value=>[...new Set(value.split(/[,，]/).map(name=>name.trim()).filter(Boolean).map(name=>{
          const mon=pick(name);
          if(!mon)throw Error('디지몬 이름을 확인하세요 · '+name);
          return mon.id;
        }))];
        request.format=diversity.format;
        const include=ids(diversity.include),exclude=ids(diversity.exclude);
        if(include.some(id=>exclude.includes(id)))throw Error('같은 디지몬을 필수와 제외에 동시에 지정했습니다.');
        request.diversity={...diversity,include,exclude};
        request.candidates=publicCandidates(catalog,standards,model,comparisonStage,data.combat,boss,platinumPercent[boss],gearCrit,mixed);
      }else if(isPublic)request.bosses=Object.keys(bossAdvantage).map(boss=>({boss,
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
  function publicTeam(team,markOrdinary=false){
    return el('ul',{className:'boss-team'},team.rows.map(mon=>el('li',{},mon.name,
      markOrdinary&&mon.easyGrowth?el('small',{className:'ordinary-label'},'일반체'):null)));
  }
  function publicFormat(boss,entry){
    const basic=entry.format==='raid';
    const {best,ties,platinum,threshold,exchange,exchangeTies,easy,featured,swap,rageSwap}=entry;
    const difference=team=>{
      const delta=(team.total/best.total-1)*100;
      return '최고 덱 대비 '+n(Math.abs(delta))+'% '+(delta<-1e-9?'낮음':delta>1e-9?'높음':'차이');
    };
    function scoreChange(team,from=best){
      const delta=team.total-from.total;
      return el('p',{},'120초 공격 지표 '+n(from.total)+' → '+n(team.total)+
        ' · '+(delta>1e-7?'+':delta<-1e-7?'−':'')+n(Math.abs(delta))+
        ' ('+(delta>1e-7?'+':delta<-1e-7?'−':'')+n(Math.abs(delta/from.total*100))+'%)');
    }
    function rosterChange(team){
      const removed=best.rows.filter(mon=>!team.rows.some(member=>member.id===mon.id));
      const added=team.rows.filter(mon=>!best.rows.some(member=>member.id===mon.id));
      return removed.length?el('p',{},'제외 '+removed.map(mon=>mon.name).join(', ')+' / 추가 '+added.map(mon=>mon.name).join(', ')):null;
    }
    const summary=(label,team,open=false)=>team?el('details',{open},el('summary',{},label+' · '+difference(team)),
      scoreChange(team),rosterChange(team),publicTeam(team)):
      el('p',{},label+' · 역할 조건을 충족하는 덱이 없습니다.');
    const swapLine=(change,from)=>el('li',{},el('strong',{},change.outgoing.name+' → '+change.incoming.name),
      scoreChange(change,from),
      el('small',{},'교체 멤버 기여도 '+n(change.outgoing.raidIndex)+' → '+n(change.rows.find(mon=>mon.id===change.incoming.id).raidIndex)));
    const first=featured.find(item=>item.label==='오메가몬 alter-S 포함');
    const rage=featured.find(item=>item.label==='벨페몬:레이지모드 포함')?.team;
    return section(el('h4',{},boss+' '+(basic?'기본 레이드':'클랜 레이드')),
      el('small',{},basic?'딜러 5':'딜러 3 · 탱커 1 · 힐러 1'),
      entry.approximate?el('p',{},'근사 탐색 결과'):null,
      first?.team?summary(first.label,first.team,true):null,
      best?el('div',{className:'boss-best'},el('strong',{},'최고 점수 덱'),
        el('p',{},'120초 공격 지표 '+n(best.total)),publicTeam(best)):el('p',{},'역할 조건을 충족하는 덱이 없습니다.'),
      ties.length?el('details',{},el('summary',{},'최고 점수 동점 덱 '+ties.length+'개'),ties.map(team=>
        el('div',{},scoreChange(team),rosterChange(team),publicTeam(team)))):null,
      best?featured.filter(item=>item!==first).map(item=>summary(item.label,item.team)):null,
      rageSwap.length?el('details',{open:true},el('summary',{},'지드밀레니엄몬·밀레니엄몬 유지 · 벨페몬만 교체'),
        el('ul',{},rageSwap.map(change=>swapLine(change,rage)))):null,
      platinum?el('details',{open:true},el('summary',{},'플래티나워매몬 교체 기준'),
        el('p',{},'현재 속성 배율 '+n(platinumPercent[boss])+'%'+(best?' · '+difference(platinum):'')),
        threshold==null?null:el('p',{},'미편성 최고 덱과 같아지는 배율 약 '+n(threshold*100)+'%. 이보다 높으면 편성 덱이 앞섭니다.'),
        scoreChange(platinum),rosterChange(platinum),publicTeam(platinum)):null,
      best?el('details',{open:Boolean(easy)},el('summary',{},'일반체를 더 넣은 대안'),
        easy?[el('p',{},'일반체 '+best.rows.filter(mon=>mon.easyGrowth).length+' → '+easy.rows.filter(mon=>mon.easyGrowth).length+
          '마리 · '+difference(easy)),scoreChange(easy),rosterChange(easy),publicTeam(easy,true)]
        :el('p',{},'최고 덱과 '+n(easyGrowthLoss*100)+'% 이내에서 일반체 수를 늘릴 수 있는 편성이 없습니다.')):null,
      swap.length?el('details',{},el('summary',{},'한 자리 교체 · '+swap.length+'개'),el('ul',{},swap.map(change=>swapLine(change,best)))):null,
      best?exchange?[summary('겹치는 디지몬 없는 대체 덱',exchange),
        ...exchangeTies.map(team=>summary('비중복 대체 덱 동점',team))]:
        el('p',{},'역할 조건을 충족하는 비중복 대체 덱이 없습니다.'):null);
  }
  function diversitySection(){
    const set=(key,value)=>{diversity[key]=value;diversityResult=null;};
    const range=(key,min,max)=>number(diversity[key],{min,max,step:1,onchange:event=>{
      const input=event.target;
      if(input.validity.valid&&Number.isFinite(input.valueAsNumber))set(key,input.valueAsNumber);
      else input.value=diversity[key];
    }});
    const names=key=>el('input',{list:'future-species',value:diversity[key],placeholder:'이름을 쉼표로 구분',
      onchange:event=>set(key,event.target.value)});
    const baseline=diversityResult?.baseline;
    const reference=new Set(baseline?.rows.map(mon=>mon.speciesId));
    const card=(team,label)=>el('details',{},
      el('summary',{},label+' · '+n(team.total/baseline.total*100)+'% 유지 · '+n(team.total)),
      publicTeam(team),
      el('p',{},'일반체 '+team.rows.filter(mon=>mon.easyGrowth).length+' · 단일체 '+team.rows.filter(mon=>!mon.easyGrowth).length),
      el('p',{},'최강 덱에서 빠짐 · '+(baseline.rows.filter(mon=>!team.rows.some(other=>other.speciesId===mon.speciesId)).map(mon=>mon.name).join(', ')||'없음')),
      el('p',{},'새로 편성 · '+(team.rows.filter(mon=>!reference.has(mon.speciesId)).map(mon=>mon.name).join(', ')||'없음')),
      el('details',{},el('summary',{},'발동 배치효과'),team.active.length?
        el('ul',{},team.active.map(effect=>el('li',{},effect.name))):el('p',{},'발동 효과 없음')));
    function findDecks(){
      const results=el('div',{className:'stack'});
      const normalized=value=>value.normalize('NFKC').toLowerCase().replace(/[\s:·_-]/g,'');
      const speciesDecks=diversityResult.bySpecies.slice().sort(([a],[b])=>kinds.get(a).name.localeCompare(kinds.get(b).name,'ko'));
      function show(){
        const query=normalized(deckQuery.trim());
        const matching=new Set(query?catalog.filter(mon=>[mon.name,...mon.aliases]
          .some(name=>normalized(name).includes(query))).map(mon=>mon.id):[]);
        const ranked=diversityResult.ranked.map((team,index)=>({team,index}))
          .filter(({team})=>!query||team.rows.some(mon=>matching.has(mon.speciesId)));
        const bestMatches=query?speciesDecks.filter(([id])=>matching.has(id)):[];
        results.replaceChildren(
          ...(query?[el('p',{role:'status'},'순위 덱 '+n(ranked.length)+'개 · 디지몬별 최강 덱 '+n(bestMatches.length)+'개')]:[]),
          ...bestMatches.map(([id,team])=>card(team,kinds.get(id).name+' 포함 최강 덱')),
          ...(ranked.length?ranked.map(({team,index})=>card(team,(index+1)+'위 대안')):
            [el('p',{},query?'순위 목록에 일치하는 덱이 없습니다.':'조건을 만족하는 대안 덱이 없습니다.')]));
      }
      show();
      return el('div',{className:'stack'},
        field('대안 결과에서 디지몬 찾기',el('input',{type:'search',value:deckQuery,placeholder:'예: 알파몬',
          oninput:event=>{deckQuery=event.target.value;show();}})),
        results);
    }
    return section(el('h2',{},'다양한 대안 덱 순위'),
      el('div',{className:'fields'},
        field('대안 탐색 보스',select(Object.keys(bossAdvantage).map(boss=>[boss,boss]),diversity.boss,value=>set('boss',value))),
        field('대안 레이드 유형',select(formats.map(([id,label])=>[id,label]),diversity.format,value=>set('format',value))),
        field('최소 공격력 유지율 (%)',range('retain',0,100)),
        field('표시할 대안 수',select(['30','100','300'].map(count=>[count,count+'개']),String(diversity.limit),
          value=>set('limit',Number(value)))),
        field('덱 간 최대 중복',select([['4','제한 없음'],...['3','2','1','0'].map(count=>[count,count+'마리'])],
          String(diversity.overlap),value=>set('overlap',Number(value)))),
        field('일반체 최소 수',range('minOrdinary',0,5)),
        field('일반체 최대 수',range('maxOrdinary',0,5)),
        field('필수 디지몬',names('include')),field('제외 디지몬',names('exclude'))),
      el('label',{className:'check'},el('input',{type:'checkbox',checked:diversity.mixed,onchange:event=>set('mixed',event.target.checked)}),'속성 혼합 편성'),
      el('small',{},'속성 혼합 시 비우세 후보는 100%로 가정합니다. 단일체 수는 기존 일반체 목록 외의 편성 수입니다.'),
      row(button('대안 덱 순위 찾기',()=>begin('diversity'),{className:'primary',disabled:Boolean(worker)}),
        runType==='diversity'&&worker?button('대안 탐색 취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();}):null),
      runType==='diversity'&&worker?el('p',{role:'status'},n(progress?.scanned??0)+'조합 확인 중'):null,
      runType==='diversity'&&message?el('p',{role:'status'},message):null,
      diversityResult?(baseline?[
        el('p',{},'비교 기준 최강 덱 · '+n(baseline.total)+' · '+n(diversityResult.scanned)+'조합 검사'),
        publicTeam(baseline),
        findDecks(),
        el('details',{},el('summary',{},'단일체 수량별 최강 덱'),diversityResult.byCount.map((team,count)=>
          team?card(team,count===5?'일반체 전용':'단일체 '+(5-count)+'마리'):null)),
        el('details',{},el('summary',{},'디지몬별 포함 최강 덱'),
          diversityResult.bySpecies.slice().sort(([a],[b])=>kinds.get(a).name.localeCompare(kinds.get(b).name,'ko'))
            .map(([id,team])=>card(team,kinds.get(id).name)))
      ]:el('p',{},'비교 기준을 충족하는 덱이 없습니다.')):null);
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
          cancel();platinumPercent[boss]=value;diversityResult=null;publicResults=null;refresh();
        }})))),
      el('small',{},'강화 참고치 (백신 / 바이러스 / 데이터 보스 순) · 10강 70 / 120 / 170%, 15강 80 / 135 / 195%, 20강 95 / 160 / 245%'),
      el('label',{className:'check'},el('input',{type:'checkbox',checked:gearCrit,onchange:event=>{
        cancel();gearCrit=event.target.checked;diversityResult=null;publicResults=null;refresh();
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
          field('배치효과 중첩',select([['add','합연산'],['multiply','곱연산']],stacking,value=>{stacking=value;cancel();result=null;diversityResult=null;publicResults=null;refresh();})),
          row(button('탐색 시작',()=>begin(),{className:'primary',disabled:Boolean(worker)}),
            worker&&runType==='personal'?button('취소',()=>{cancel();message='탐색을 취소했습니다.';refresh();}):null),
          progress&&runType==='personal'?el('p',{role:'status'},n(progress.scanned)+'조합 확인 중'):null,
          message&&runType==='personal'?el('p',{role:'status'},message):null),
        output(),publicSection(),diversitySection())];
  };
}
