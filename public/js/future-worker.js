import {easyGrowthAlternative,rankAlternatives,searchFuture} from './future-search.js';

const higher=(a,b)=>a&&(!b||a.total>=b.total)?a:b;

function compareBoss(data,boss,candidates){
  const platinum=candidates.find(entry=>entry.platinum);
  const others=candidates.filter(entry=>!entry.platinum);
  return ['raid','clan'].map(format=>{
    const basic=format==='raid';
    const progress=p=>{
      if(p.scanned%2500===0)self.postMessage({type:'progress',boss,...p});
    };
    const request={...data,candidates:others,format,limit:24,budget:1000000,trackTies:true};
    const base=searchFuture({...request,trackEasy:true},progress);
    const comparison=!basic&&platinum?searchFuture({...request,candidates,required:platinum,
      trackEasy:true,baseline:base.ranked[0]?.total},progress):null;
    const best=higher(base.ranked[0],comparison?.ranked[0]);
    const ties=[...base.ties,...(comparison?.ties??[])].filter(team=>
      best&&team!==best&&Math.abs(team.total-best.total)<=1e-7);
    const next=[...base.ranked,...(comparison?.ranked??[])].filter(team=>best&&team.total<best.total-1e-7)
      .sort((a,b)=>b.total-a.total).slice(0,5);
    const pool=basic?others:candidates;
    const reference=new Set(best?.rows.map(entry=>entry.id));
    const exchange=best?searchFuture({...request,candidates:pool.filter(entry=>!reference.has(entry.id))},progress):null;
    const easy=easyGrowthAlternative(best,[base,comparison]);
    return {format,best,ties,next,easy,base:base.ranked[0],platinum:comparison?.ranked[0],threshold:comparison?.threshold,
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
    }else if(data.recommend){
      const byTarget=new Map();
      const result=searchFuture({...data,onTeam(team){
        for(const mon of team.rows){
          if(mon.locked)continue;
          if(team.total>(byTarget.get(mon.speciesId)?.total??-1))byTarget.set(mon.speciesId,team);
        }
      }},p=>self.postMessage({type:'progress',...p}));
      self.postMessage({type:'done',result:{...result,byTarget:[...byTarget].sort((a,b)=>b[1].total-a[1].total)}});
    }else if(data.bosses){
      const results=data.bosses.map(({boss,candidates})=>({boss,formats:compareBoss(data,boss,candidates)}));
      self.postMessage({type:'publicDone',results});
    }else{
      const result=searchFuture(data,p=>self.postMessage({type:'progress',...p}));
      self.postMessage({type:'done',result});
    }
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
