import {searchFuture} from './future-search.js';
self.onmessage=({data})=>{
  try{
    const result=searchFuture(data,p=>self.postMessage({type:'progress',...p}));
    self.postMessage({type:'done',result});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
