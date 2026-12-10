const key='soulchaser.future.v2';
const previousKey='soulchaser.future.v1';

export function loadFutureState(stageIds,speciesIds,storage=localStorage){
  const raw=storage.getItem(key);
  if(raw!==null){
    const parsed=JSON.parse(raw);
    return parsed.map(row=>({
      speciesId:speciesIds.has(row.speciesId)?row.speciesId:null,
      stage:stageIds.has(row.stage)?row.stage:'t6',
      ...(row.fixed===true?{fixed:true}:{}),
      ...(row.privateRecord && typeof row.privateRecord==='object'?{privateRecord:row.privateRecord}:{}),
    }));
  }
  const previous=JSON.parse(storage.getItem(previousKey)??'null');
  const candidates=(previous?.slots??[]).filter(row=>row && speciesIds.has(row.speciesId)).map(row=>{
    const stage=row.stage??previous.plans?.[row.speciesId]?.stage??previous.stage;
    return {speciesId:row.speciesId,stage:stageIds.has(stage)?stage:'t6'};
  });
  if(candidates.length)saveFutureState(candidates,storage);
  return candidates.length?candidates:[{speciesId:null,stage:'t6'}];
}

export function saveFutureState(candidates,storage=localStorage){
  storage.setItem(key,JSON.stringify(candidates.map(({speciesId,stage,privateRecord,fixed})=>({speciesId,stage,...(fixed?{fixed:true}:{}),...(privateRecord?{privateRecord}:{})}))));
}
