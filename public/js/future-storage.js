const key='soulchaser.future.v1';
const fresh=()=>({slots:Array(5).fill(null),presets:[],plans:{},stage:'t6',stacking:'add'});
const object=x=>x && typeof x==='object'&&!Array.isArray(x);
export function validateFuture(state,species,stageIds){
  const ids=new Set(species.map(s=>s.id));
  const slotList=slots=>Array.isArray(slots)&&slots.length===5&&slots.every(s=>s===null||
    (object(s)&&ids.has(s.speciesId)&&(s.stage===undefined||stageIds.has(s.stage))));
  if(!object(state)||!slotList(state.slots)||!Array.isArray(state.presets)
    || !state.presets.every(p=>p && typeof p.name==='string' && p.name.trim() && typeof p.id==='string' && slotList(p.slots))
    || new Set(state.presets.map(p=>p.id)).size!==state.presets.length
    || !object(state.plans)||!stageIds.has(state.stage)||!['add','multiply'].includes(state.stacking)){
    throw Error('미래 덱 백업 형식 또는 종류 참조가 올바르지 않습니다.');
  }
  for(const [id,plan] of Object.entries(state.plans)){
    if(!ids.has(id)||!object(plan)||(plan.origin!==undefined && (!Number.isFinite(plan.origin)||plan.origin<=0))
      || (plan.role!==undefined&&!['딜러','탱커','힐러'].includes(plan.role))
      || (plan.stage!==undefined&&!stageIds.has(plan.stage))){
      throw Error('미래 육성 목표 또는 임시 공격력 오류 · '+id);
    }
  }
  return state;
}
export function loadFutureState(storage=localStorage){
  const raw=storage.getItem(key);
  return raw===null?fresh():JSON.parse(raw);
}
export function saveFutureState(state,storage=localStorage){storage.setItem(key,JSON.stringify(state));}
export const futureBackup=state=>({format:'soulchaser-future',version:1,state});
export function restoreFutureBackup(document,species,stageIds){
  if(document?.format!=='soulchaser-future'||document.version!==1)throw Error('지원하지 않는 미래 덱 백업입니다.');
  return validateFuture(document.state,species,stageIds);
}
