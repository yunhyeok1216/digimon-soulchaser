import {searchFuture} from './future-search.js';
self.onmessage=({data})=>{
  try{
    if(data.bosses){
      const results=data.bosses.map(({boss,candidates})=>{
        const result=searchFuture({...data,candidates,limit:1,budget:1000000,replacements:true},
          p=>self.postMessage({type:'progress',boss,...p}));
        return {boss,candidateCount:candidates.length,...result};
      });
      self.postMessage({type:'publicDone',results});
    }else{
      const result=searchFuture(data,p=>self.postMessage({type:'progress',...p}));
      self.postMessage({type:'done',result});
    }
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
