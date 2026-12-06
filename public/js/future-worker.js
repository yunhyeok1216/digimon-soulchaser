import {easyGrowthAlternative,searchFuture} from './future-search.js';

function compareBoss(data,boss,candidates){
  const platinum=candidates.find(entry=>entry.platinum);
  const others=candidates.filter(entry=>!entry.platinum);
  return ['raid','clan'].map(format=>{
    const progress=p=>{
      if(p.scanned%2500===0)self.postMessage({type:'progress',boss,...p});
    };
    const request={...data,candidates:others,format,limit:1,budget:1000000};
    const base=searchFuture({...request,trackEasy:true},progress);
    const comparison=platinum?searchFuture({...request,candidates,
      format:format==='raid'?'mixed':'clan',required:platinum,trackEasy:format==='clan',baseline:base.ranked[0]?.total},progress):null;
    const best=format==='clan'&&(comparison?.ranked[0]?.total??-1)>(base.ranked[0]?.total??-1)
      ?comparison.ranked[0]:base.ranked[0];
    const exchange=best?searchFuture({...request,candidates:format==='clan'?candidates:others,
      reference:new Set(best.rows.map(entry=>entry.id))},progress):null;
    const easy=easyGrowthAlternative(best,format==='clan'?[base,comparison]:[base]);
    return {format,best,easy,base:base.ranked[0],platinum:comparison?.ranked[0],threshold:comparison?.threshold,
      exchange:exchange?.ranked[0],approximate:[base,comparison,exchange].some(result=>result?.approximate)};
  });
}

self.onmessage=({data})=>{
  try{
    if(data.bosses){
      const results=data.bosses.map(({boss,candidates})=>({boss,formats:compareBoss(data,boss,candidates)}));
      self.postMessage({type:'publicDone',results});
    }else{
      const result=searchFuture(data,p=>self.postMessage({type:'progress',...p}));
      self.postMessage({type:'done',result});
    }
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
