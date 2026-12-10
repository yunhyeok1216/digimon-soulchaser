import {easyGrowthLoss,scoreFuture} from './future-engine.js';
const quotas={clan:{딜러:3,탱커:1,힐러:1},raid:{딜러:5}};
const mix=id=>Array.from(id).reduce((hash,ch)=>Math.imul(hash^ch.charCodeAt(0),16777619),2166136261)>>>0;
export function searchFuture({candidates,effects,species,settings,format,limit=10,budget=75000,required,reference,baseline,trackEasy=false,groups=[],minChanges=2,onTeam,trackTies=false,maxCopies=1,locked=[]}, progress=()=>{}){
  const ranked=[], selected=[], roleCounts={};
  const roleLimit=quotas[format];
  const copies=new Map();
  if(roleLimit)candidates=candidates.filter(entry=>entry.role in roleLimit);
  if(required){
    selected.push(required);
    roleCounts[required.role]=1;
    candidates=candidates.filter(entry=>entry.id!==required.id);
  }
  for(const entry of [...selected,...locked])copies.set(entry.speciesId,(copies.get(entry.speciesId)??0)+1);
  for(const entry of locked){
    selected.push(entry);
    roleCounts[entry.role]=(roleCounts[entry.role]??0)+1;
  }
  const invalid=selected.length>5||[...copies.values()].some(count=>count>maxCopies)||
    (roleLimit&&Object.entries(roleCounts).some(([role,count])=>count>(roleLimit[role]??0)));
  let threshold=Infinity;
  const easyByCount=[];
  const grouped=[], ties=[];
  const poolTypes=new Set([...selected,...candidates].map(entry=>entry.speciesId));
  effects=effects.filter(effect=>effect.kind==='percent'&&Object.keys(effect.required).every(id=>poolTypes.has(id)));
  let scanned=0, valid=0, visited=0, approximate=false;
  const remaining=5-selected.length;
  const poolSize=candidates.length+(maxCopies>1?remaining-1:0);
  const upper=candidates.length===0||poolSize<remaining?0:Array.from({length:remaining},(_,i)=>i)
    .reduce((count,i)=>count*(poolSize-i)/(i+1),1);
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
      onTeam?.(result);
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
      if(trackTies){
        const previous=ranked[0]?.total;
        if(previous===undefined||result.total>previous+1e-7)ties.length=0;
        if(previous===undefined||result.total>=previous-1e-7)ties.push(result);
      }
      if(ranked.length<limit || result.total>ranked.at(-1).total){
        ranked.push(result);
        ranked.sort((a,b)=>b.total-a.total);
        if(ranked.length>limit)ranked.pop();
      }
      return;
    }
    const last=candidates.length-(maxCopies>1?1:5-selected.length);
    for(let i=start;i<=last&&!approximate;i++){
      const entry=candidates[i];
      if(roleLimit && (!(entry.role in roleLimit)||(roleCounts[entry.role]??0)>=roleLimit[entry.role]))continue;
      const copiesUsed=copies.get(entry.speciesId)??0;
      if(copiesUsed>=maxCopies&&maxCopies>1)continue;
      copies.set(entry.speciesId,copiesUsed+1);
      selected.push(entry);
      roleCounts[entry.role]=(roleCounts[entry.role]??0)+1;
      visit(maxCopies>1&&!entry.unique?i:i+1);
      copies.set(entry.speciesId,copiesUsed);
      roleCounts[entry.role]--;
      selected.pop();
    }
  }
  if(!invalid)visit(0);
  return {ranked,grouped,ties,easyByCount,threshold:Number.isFinite(threshold)?threshold:null,scanned,valid,upper,approximate};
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

export function rankAlternatives(request, options, progress){
  const {retain=90, overlap=4, minOrdinary=0, maxOrdinary=5, include=[], exclude=[], limit=30}=options;
  const candidates=request.candidates.filter(mon=>!exclude.includes(mon.speciesId));
  const scan={...request,limit:1,budget:Infinity};
  const baseline=searchFuture(scan,progress).ranked[0];
  if(!baseline)return {baseline,ranked:[],byCount:[],bySpecies:[]};
  const strongest=baseline.rows.map(mon=>mon.speciesId);
  const floor=baseline.total*retain/100;
  const byCount=[], bySpecies=new Map(), ranked=[], pool=[];
  const common=(a,b)=>{
    const remaining=b.slice();
    let count=0;
    for(const id of a){
      const index=remaining.indexOf(id);
      if(index<0)continue;
      remaining.splice(index,1);
      count++;
    }
    return count;
  };
  const lookup=new Map(candidates.map(mon=>[mon.speciesId,mon]));
  const result=searchFuture({...scan,candidates,onTeam(team){
    const ids=team.rows.map(mon=>mon.speciesId);
    const ordinary=easyCount(team.rows);
    if(ordinary<minOrdinary||ordinary>maxOrdinary||common(include,ids)!==include.length)return;
    if(team.total<floor)return;
    if(team.total>(byCount[ordinary]?.total??-1))byCount[ordinary]=team;
    for(const id of ids)if(team.total>(bySpecies.get(id)?.total??-1))bySpecies.set(id,team);
    const shared=common(ids,strongest);
    if(shared>overlap)return;
    if(overlap<4){
      pool.push({ids,total:team.total});
    }else if(ranked.length<limit||team.total>ranked.at(-1).total){
      ranked.push(team);
      ranked.sort((a,b)=>b.total-a.total);
      if(ranked.length>limit)ranked.pop();
    }
  }},progress);
  if(overlap<4){
    const accepted=[];
    pool.sort((a,b)=>b.total-a.total);
    for(const team of pool){
      if(accepted.some(ids=>common(team.ids,ids)>overlap))continue;
      accepted.push(team.ids);
      ranked.push(scoreFuture(team.ids.map(id=>lookup.get(id)),request.effects,request.species,request.settings));
      if(ranked.length===limit)break;
    }
  }
  return {baseline,ranked,byCount,bySpecies:[...bySpecies],scanned:result.scanned};
}
