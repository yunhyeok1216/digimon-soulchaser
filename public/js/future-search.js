import {scoreFuture} from './future-engine.js';
const quotas={clan:{딜러:3,탱커:1,힐러:1},raid:{딜러:5}};
const mix=id=>Array.from(id).reduce((hash,ch)=>Math.imul(hash^ch.charCodeAt(0),16777619),2166136261)>>>0;
export function searchFuture({candidates,effects,species,settings,format,limit=10,budget=75000}, progress=()=>{}){
  const ranked=[], selected=[], roleCounts={};
  const roleLimit=quotas[format];
  let scanned=0, valid=0, visited=0, approximate=false;
  const possible=n=>n<5?0:n*(n-1)*(n-2)*(n-3)*(n-4)/120;
  const upper=possible(candidates.length);
  // Keep every eligible candidate. Reorder large sets to spread the bounded enumeration across species.
  if(upper>budget){
    candidates=candidates.slice().sort((a,b)=>mix(a.speciesId)-mix(b.speciesId));
  }
  function visit(start){
    if(approximate)return;
    if(++visited>budget*8){approximate=true;return;}
    if(selected.length===5){
      if(scanned>=budget){approximate=true;return;}
      scanned++;
      if(scanned%500===0)progress({scanned,valid,upper});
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
      selected.push(entry);
      roleCounts[entry.role]=(roleCounts[entry.role]??0)+1;
      visit(i+1);
      roleCounts[entry.role]--;
      selected.pop();
    }
  }
  visit(0);
  return {ranked,scanned,valid,upper,approximate};
}
