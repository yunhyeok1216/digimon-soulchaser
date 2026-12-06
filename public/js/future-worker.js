import {scoreFuture} from './future-engine.js';
import {easyGrowthAlternative,rankAlternatives,searchFuture} from './future-search.js';

const highlights={
  바이러스:[['오메가몬 조합','d171','d172'],['알파몬 조합','d155','d156']],
  데이터:[['오메가몬 alter-S 포함','d173'],['지드밀레니엄몬 + 밀레니엄몬','d191','d092'],
    ['벨페몬:레이지모드 포함','d191','d092','d105']]
};
const higher=(a,b)=>a&&(!b||a.total>=b.total)?a:b;

function singleSwap(team,candidates,data,outId){
  if(!team)return [];
  const used=new Set(team.rows.map(mon=>mon.id));
  const swaps=[];
  let best=-Infinity;
  for(const outgoing of team.rows){
    if(outId&&outgoing.speciesId!==outId)continue;
    for(const incoming of candidates){
      if(used.has(incoming.id)||outgoing.role!==incoming.role)continue;
      const rows=team.rows.map(mon=>mon.id===outgoing.id?incoming:mon);
      const result=scoreFuture(rows,data.effects,data.species,data.settings);
      if(result.total>best+1e-7)swaps.length=0;
      if(result.total>=best-1e-7)swaps.push({...result,incoming,outgoing});
      best=Math.max(best,result.total);
    }
  }
  return swaps;
}

function compareBoss(data,boss,candidates){
  const platinum=candidates.find(entry=>entry.platinum);
  const others=candidates.filter(entry=>!entry.platinum);
  return ['raid','clan'].map(format=>{
    const basic=format==='raid';
    const labels=(highlights[boss]??[]).filter(([label])=>basic?label!=='벨페몬:레이지모드 포함':label!=='오메가몬 alter-S 포함');
    const groups=labels.map(([, ...ids])=>ids);
    const progress=p=>{
      if(p.scanned%2500===0)self.postMessage({type:'progress',boss,...p});
    };
    const request={...data,candidates:others,format,limit:1,budget:1000000,trackTies:true};
    const base=searchFuture({...request,trackEasy:true,groups},progress);
    const comparison=!basic&&platinum?searchFuture({...request,candidates,required:platinum,
      trackEasy:true,groups,baseline:base.ranked[0]?.total},progress):null;
    const best=higher(base.ranked[0],comparison?.ranked[0]);
    const ties=[...base.ties,...(comparison?.ties??[])].filter(team=>
      best&&team!==best&&Math.abs(team.total-best.total)<=1e-7);
    const pool=basic?others:candidates;
    const reference=new Set(best?.rows.map(entry=>entry.id));
    const exchange=best?searchFuture({...request,candidates:pool.filter(entry=>!reference.has(entry.id))},progress):null;
    const easy=easyGrowthAlternative(best,[base,comparison]);
    const featured=labels.map(([label],i)=>({label,team:higher(base.grouped[i],comparison?.grouped[i])}));
    const rage=featured.find(item=>item.label==='벨페몬:레이지모드 포함')?.team;
    return {format,best,ties,easy,base:base.ranked[0],platinum:comparison?.ranked[0],threshold:comparison?.threshold,
      featured,swap:singleSwap(best,pool,data),rageSwap:singleSwap(rage,pool,data,'d105'),
      exchange:exchange?.ranked[0],exchangeTies:exchange?.ties.filter(team=>team!==exchange.ranked[0]&&
        Math.abs(team.total-exchange.ranked[0].total)<=1e-7)??[],approximate:[base,comparison,exchange].some(result=>result?.approximate)};
  });
}

self.onmessage=({data})=>{
  try{
    if(data.diversity){
      const candidates=data.candidates.filter(mon=>data.format!=='raid'||!mon.platinum);
      const result=rankAlternatives({...data,candidates},data.diversity,p=>{
        if(p.scanned%5000===0)self.postMessage({type:'progress',...p});
      });
      self.postMessage({type:'diversityDone',result});
    }else if(data.bosses){
      const results=data.bosses.map(({boss,candidates})=>({boss,formats:compareBoss(data,boss,candidates)}));
      self.postMessage({type:'publicDone',results});
    }else{
      const result=searchFuture(data,p=>self.postMessage({type:'progress',...p}));
      self.postMessage({type:'done',result});
    }
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
