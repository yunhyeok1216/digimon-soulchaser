import {loadData} from '../public/js/data.js';
import {loadFuture,roles,stages,validateGrowth,validateStandards} from '../public/js/future-engine.js';
import {columns,draftToDocument,draftsFromRaid,draftsFromStandards,exportCSV,importCSV} from '../public/js/future-import.js';
import {button,check,download,el,field,n,row,section,select} from '../public/js/dom.js';
const root=document.querySelector('#future-admin'),status=document.querySelector('#future-status');
let species,model,version,drafts=[],approval=false,preview;
const choices={role:[['','역할 선택'],...roles.map(role=>[role,role])],
  method:[['direct','직접 실측'],['reverse','역산'],['unknown','미확인']],
  status:[['pending','검증 대기'],['estimated','추정'],['verified','확인']]};
function report(action){
  return async (...args)=>{
    try{await action(...args);}
    catch(error){status.textContent=error.message;}
  };
}
function reset(){approval=false;preview=null;status.textContent='';}
function append(imported){drafts.push(...imported);reset();render();}
function file(label,extensions,callback){
  return field(label,el('input',{type:'file',accept:extensions,onchange:report(async event=>{
    const source=event.target.files[0];
    if(source)callback(await source.text());
    event.target.value='';
  })}));
}
function csvDownload(){
  const link=el('a',{href:URL.createObjectURL(new Blob(['\uFEFF',exportCSV(drafts)],{type:'text/csv;charset=utf-8'})),download:'standard-attack.csv'});
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function render(){
  const modelInput=el('textarea',{rows:9,value:JSON.stringify(model,null,2)});
  const approved=check('출처·계정 조건을 검토했고 공용 데이터로 내보내는 것을 승인합니다',approval,value=>{approval=value;});
  const bulk=el('textarea',{rows:3,placeholder:'CSV 헤더와 데이터를 붙여 넣으세요.'});
  const inputs=(draft,key)=>{
    const update=value=>{draft[key]=value;reset();approved.querySelector('input').checked=false;};
    return choices[key]?select(choices[key],draft[key]??'',update,{'aria-label':columns[key]})
      :el('input',{value:draft[key]??'',size:key==='name'?18:9,'aria-label':columns[key],
        oninput:event=>update(event.target.value),...(key==='name'?{list:'admin-future-names'}:{})});
  };
  root.replaceChildren(
    el('details',{},el('summary',{},'성장 모델 JSON'),field('성장 모델',modelInput),
      row(button('모델 검사 및 반영',report(()=>{
        model=validateGrowth(JSON.parse(modelInput.value));reset();status.textContent='모델을 반영했습니다.';render();
      })),button('성장 모델 JSON 내보내기',()=>download('growth.json',model))),
      file('성장 모델 불러오기','.json',raw=>{model=validateGrowth(JSON.parse(raw));reset();render();})),
    section(el('h2',{},'공격력 일괄 등록'),el('p',{},'개인 보관함 자료는 표시 공격력만 초안으로 가져옵니다. 역할, 장비 보정, 육성 단계, 출처 및 패치를 확인하고 승인한 다음 JSON을 내보내세요.'),
      el('div',{className:'fields'},file('CSV 불러오기','.csv',raw=>append(importCSV(raw))),
        file('공용 공격력 JSON 불러오기','.json',raw=>append(draftsFromStandards(validateStandards(JSON.parse(raw),species,model),species))),
        file('개인 보관함 JSON 가져오기','.json',raw=>append(draftsFromRaid(JSON.parse(raw),species))),
        field('공용 데이터 버전',el('input',{value:version,oninput:event=>{version=event.target.value.trim();reset();approved.querySelector('input').checked=false;}}))),
      field('CSV 붙여넣기',bulk),row(button('붙여넣은 행 추가',report(()=>append(importCSV(bulk.value)))),
        button('개별 행 추가',()=>append([{method:'direct',status:'pending'}])),button('CSV 내보내기',csvDownload)),
      el('datalist',{id:'admin-future-names'},species.map(s=>el('option',{value:s.name}))),
      el('div',{className:'scroll'},el('table',{},
        el('thead',{},el('tr',{},[...Object.values(columns),'미리 보기','행 삭제'].map(label=>el('th',{scope:'col'},label)))),
        el('tbody',{},drafts.map((draft,i)=>{
          const item=preview?.results[i];
          return el('tr',{},Object.keys(columns).map(key=>el('td',{},inputs(draft,key))),
            el('td',{},item?.message??(item?.values?el('details',{},
              el('summary',{},'태초 '+n(item.values.origin)+' · 영원 '+n(item.values.eternal)),
              stages(model).map(stage=>el('p',{},stage.label+' · '+n(stage.id==='origin'?item.values.origin:item.values.eternal*stage.factor)))):'—')),
            el('td',{},button('삭제',()=>{drafts.splice(i,1);reset();render();})));
        })))),
      row(button('검사 및 환산 미리 보기',report(()=>{
        approval=false;
        preview=draftToDocument(drafts,species,model,version);
        status.textContent=preview.results.some(x=>x.message)?'오류 표시가 있는 행을 수정하세요.':'검사 완료 · '+preview.document.records.length+'종';
        render();
      }))),
      approved,button('승인한 공용 공격력 JSON 내보내기',report(()=>{
        const checked=draftToDocument(drafts,species,model,version);
        if(checked.results.some(x=>x.message))throw Error('오류가 있는 행을 먼저 수정하세요.');
        if(!preview||!approval)throw Error('미리 보기와 관리자 승인이 필요합니다.');
        download('standard-attack.json',checked.document);
      }))));
}
try{
  ({species}=await loadData());
  const future=await loadFuture(species);
  ({model}=future);
  version=future.document.version;
  drafts=draftsFromStandards(future.document,species);
  render();
}catch(error){status.textContent=error.message;}
