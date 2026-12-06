import {easyGrowthLoss,scoreFuture} from './future-engine.js';
const quotas={clan:{딜러:3,탱커:1,힐러:1},raid:{딜러:5}};
const mix=id=>Array.from(id).reduce((hash,ch)=>Math.imul(hash^ch.charCodeAt(0),16777619),2166136261)>>>0;
export function searchFuture({candidates,effects,species,settings,format,limit=10,budget=75000,required,reference,baseline,trackEasy=false,groups=[],minChanges=2}, progress=()=>{}){
  const ranked=[], selected=[], roleCounts={};
  const roleLimit=quotas[format];
  if(roleLimit)candidates=candidates.filter(entry=>entry.role in roleLimit);
  if(required){
    selected.push(required);
    roleCounts[required.role]=1;
    candidates=candidates.filter(entry=>entry.id!==required.id);
  }
  let threshold=Infinity;
  const easyByCount=[];
  const grouped=[];
  const poolTypes=new Set([...selected,...candidates].map(entry=>entry.speciesId));
  effects=effects.filter(effect=>effect.kind==='percent'&&Object.keys(effect.required).every(id=>poolTypes.has(id)));
  let scanned=0, valid=0, visited=0, approximate=false;
  const remaining=5-selected.length;
  const upper=candidates.length<remaining?0:Array.from({length:remaining},(_,i)=>i)
    .reduce((count,i)=>count*(candidates.length-i)/(i+1),1);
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
      if(reference&&selected.filter(entry=>!reference.has(entry.id)).length<minChanges)return;
      valid++;
      const result=scoreFuture(selected,effects,species,settings);
      if(result.total===null)return;
      if(required&&baseline!==undefined){
        const row=result.rows.find(entry=>entry.id===required.id);
        const slope=row.final*row.raidWeight*(row.critFactor??1);
        if(slope>0)threshold=Math.min(threshold,Math.max(0,(baseline-(result.total-row.raidIndex))/slope));
      }
      for(const [i,ids] of groups.entries()){
        if(result.total>(grouped[i]?.total??-1)&&ids.every(id=>selected.some(entry=>entry.speciesId===id)))grouped[i]=result;
      }
      if(trackEasy){
        const count=easyCount(selected);
        if(result.total>(easyByCount[count]?.total??-1))easyByCount[count]=result;
      }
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
  return {ranked,grouped,easyByCount,threshold:Number.isFinite(threshold)?threshold:null,scanned,valid,upper,approximate};
}


const easyCount=team=>team.filter(entry=>entry.easyGrowth).length;

export function easyGrowthAlternative(best,searches){
  if(!best)return null;
  const floor=best.total*(1-easyGrowthLoss);
  for(let count=5;count>easyCount(best.rows);count--){
    const alternatives=searches.map(result=>result?.easyByCount[count]).filter(team=>team&&team.total>=floor);
    if(alternatives.length)return alternatives.reduce((a,b)=>a.total>=b.total?a:b);
  }
  return null;
}
