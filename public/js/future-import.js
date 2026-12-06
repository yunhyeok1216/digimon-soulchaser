import {measure,roles,validateStandards} from './future-engine.js';

export const columns={name:'이름 또는 ID',role:'역할',method:'입력 방식',origin:'태초 공격력',
  attack:'표시 공격력',gear:'장비 보정',stars:'강화돌파',transcend:'초월',level:'레벨',
  account:'측정 당시 계정 조건',source:'출처',patch:'패치',status:'검증 상태',note:'비고'};
const defaults={method:'unknown',status:'pending'};
const optional=value=>value===''||value==null?undefined:Number(value);
const methods=['direct','reverse','unknown'];

export function draftToDocument(rows,species,model,version){
  const records=new Map();
  const results=[];
  for(const draft of rows){
    const name=String(draft.name??'').trim();
    const match=species.find(s=>s.id===name||s.name===name);
    const aliases=species.filter(s=>s.aliases.includes(name));
    const mon=match??(aliases.length===1?aliases[0]:null);
    try{
      if(!mon)throw Error('미등록 또는 모호한 디지몬 이름');
      const role=draft.role?.trim()||null;
      if(!roles.includes(role))throw Error('역할 누락 또는 오류');
      const method=draft.method;
      if(!methods.includes(method))throw Error('입력 방식 오류');
      if(!draft.source?.trim()||!draft.patch?.trim()||!['verified','pending','estimated'].includes(draft.status)){
        throw Error('출처·패치·검증 상태를 확인하세요.');
      }
      const measurement={source:draft.source,patch:draft.patch,status:draft.status,account:draft.account??''};
      const row=records.get(mon.id)??{speciesId:mon.id,role,source:draft.source,patch:draft.patch,status:draft.status};
      if(row.role!==role||row[method]||(records.has(mon.id)&&(method==='unknown'||(!row.direct&&!row.reverse)))){
        throw Error('중복 데이터 또는 역할 불일치');
      }
      let values=null;
      if(method!=='unknown'){
        const input=method==='direct'?{origin:optional(draft.origin)}:
          Object.fromEntries(['attack','gear','stars','transcend','level'].map(key=>[key,optional(draft[key])]));
        values=measure({method,...input},model);
        row[method]={...input,...measurement,...values};
      }
      if(draft.note?.trim())row.note=draft.note.trim();
      records.set(mon.id,row);
      results.push({values,id:mon.id});
    }catch(error){results.push({message:error.message});}
  }
  const document={version,records:[...records.values()]};
  if(results.every(x=>!x.message))validateStandards(document,species,model);
  return {document,results};
}

export function draftsFromStandards(document,species){
  return document.records.flatMap(row=>{
    const name=species.find(s=>s.id===row.speciesId)?.name??row.speciesId;
    const entries=['direct','reverse'].filter(method=>row[method]);
    if(!entries.length)entries.push('unknown');
    return entries.map(method=>({...defaults,...row,...row[method],name,method}));
  });
}

export function draftsFromRaid(raw,species){
  const archive=raw?.state??raw;
  if(Array.isArray(archive?.inventory)){
    const {account}=archive;
    return archive.inventory.map(mon=>({...defaults,method:'reverse',
      name:species.find(s=>s.id===mon.speciesId)?.name??mon.legacyName??mon.speciesId,
      attack:mon.atk,account:account?JSON.stringify(account):'',source:'개인 보관함 가져오기'}));
  }
  if(archive?.mons && typeof archive.mons==='object'){
    return Object.entries(archive.mons).map(([name,mon])=>({...defaults,method:'reverse',name,
      attack:mon.atk,account:archive.account?JSON.stringify(archive.account):'',source:'v0.5 개인 보관함 가져오기'}));
  }
  throw Error('지원하는 개인 보관함 JSON이 아닙니다.');
}

function parseCSV(text){
  const rows=[];
  let row=[], value='', quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}
      else if(!value||quoted)quoted=!quoted;
      else throw Error('CSV 따옴표를 확인하세요.');
    }else if(!quoted&&(ch===','||ch==='\n'||ch==='\r')){
      row.push(value);value='';
      if(ch!==','){rows.push(row);row=[];if(ch==='\r'&&text[i+1]==='\n')i++;}
    }else value+=ch;
  }
  if(quoted)throw Error('닫히지 않은 CSV 따옴표가 있습니다.');
  if(value||row.length)rows.push([...row,value]);
  return rows;
}
export function importCSV(text){
  const [header,...rows]=parseCSV(text.replace(/^\uFEFF/,''));
  if(!header?.includes('name')||!header.includes('method') || new Set(header).size!==header.length)throw Error('CSV 헤더에 name과 method가 필요합니다.');
  return rows.filter(row=>row.some(value=>value.trim())).map(row=>{
    if(row.length!==header.length)throw Error('CSV 열 개수가 일치하지 않습니다.');
    return {...defaults,...Object.fromEntries(header.map((key,i)=>[key,row[i]]))};
  });
}
export function exportCSV(rows){
  const fields=Object.keys(columns);
  const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
  return [fields.join(','),...rows.map(row=>fields.map(key=>quote(row[key])).join(','))].join('\r\n')+'\r\n';
}
