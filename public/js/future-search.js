import {scoreFuture} from './future-engine.js';
const quotas={clan:{딜러:3,탱커:1,힐러:1},raid:{딜러:5}};
const mix=id=>Array.from(id).reduce((hash,ch)=>Math.imul(hash^ch.charCodeAt(0),16777619),2166136261)>>>0;
export function searchFuture({candidates,effects,species,settings,format,required=[],limit=15,budget=75000}, progress=()=>{}){
  const ranked=[], selected=[], roleCounts={}, typeCounts={};
  const roleLimit=quotas[format];
  const wanted=[...new Set(required)];
  let scanned=0, valid=0, visited=0, approximate=false;
  const possible=n=>n<5?0:n*(n-1)*(n-2)*(n-3)*(n-4)/120;
  const upper=possible(candidates.length);
  // Keep every eligible candidate. Reorder large sets to spread the bounded enumeration across species.
  if(upper>budget){
    candidates=candidates.slice().sort((a,b)=>mix(a.speciesId)-mix(b.speciesId)||(a.copy??0)-(b.copy??0));
  }
  const last=new Map();
  candidates.forEach((item,i)=>last.set(item.speciesId,i));
  function visit(start){
    if(approximate)return;
    if(++visited>budget*8){approximate=true;return;}
    if(wanted.some(id=>!typeCounts[id]&&(last.get(id)??-1)<start))return;
    if(selected.length===5){
      if(scanned>=budget){approximate=true;return;}
      scanned++;
      if(scanned%500===0)progress({scanned,valid,upper});
      if(wanted.some(id=>!typeCounts[id]))return;
      valid++;
      const result=scoreFuture(selected,effects,species,settings);
      if(result.total===null)return;
      if(ranked.length<limit || result.total>ranked.at(-1).total){
        ranked.push(result);
        ranked.sort((a,b)=>b.total-a.total);
        if(ranked.length>limit)ranked.pop();
      }
      return;
    }
    for(let i=start;i<=candidates.length-(5-selected.length)&&!approximate;i++){
      const entry=candidates[i];
      if(roleLimit && (!(entry.role in roleLimit)||(roleCounts[entry.role]??0)>=roleLimit[entry.role]))continue;
      if(entry.copy>0 && !selected.some(c=>c.speciesId===entry.speciesId&&c.copy===entry.copy-1))continue;
      selected.push(entry);
      typeCounts[entry.speciesId]=(typeCounts[entry.speciesId]??0)+1;
      roleCounts[entry.role]=(roleCounts[entry.role]??0)+1;
      visit(i+1);
      roleCounts[entry.role]--;
      typeCounts[entry.speciesId]--;
      selected.pop();
    }
  }
  visit(0);
  return {ranked,scanned,valid,upper,approximate};
}
