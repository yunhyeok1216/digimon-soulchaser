import {assert, attributes, numeric, validateData} from './data.js';

const prefix = 'soulchaser.raid.v2.';
const parts = ['inventory','account','decks','settings'];
const empty = () => Array(5).fill(null);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const uid = () => crypto.randomUUID();
export const newMon = speciesId => ({id:uid(),speciesId,alias:'',atk:0,crit:0,critDmg:0,
  attributes:{},passiveTrigger:'start',passiveDamage:0,passiveChance:0,legacyName:null,legacyCritical:null});
export const defaults = () => ({
  inventory:[],
  account:{encyclopedia:0,owned:0,equipment:0,titleOn:false,titleMultiplier:1,
    costumeOn:false,tamerOn:false,tamerMultiplier:1},
  decks:{a:empty(),b:empty(),presets:[]},
  settings:{boss:'',owned:true,equipment:true,stacking:'add',
    allPending:false,ruleOverrides:{},legacyEffects:[]},
});

export function preservePreviousDeck(state) {
  const {b,presets}=state.decks;
  for (const preset of presets) {
    if (preset.name==='이전 덱 B') preset.name='이전 편성';
  }
  if (!b.some(Boolean)) return state;
  if (!presets.some(preset=>preset.slots.every((id,index)=>id===b[index]))) {
    presets.push({id:uid(),name:'이전 편성',slots:[...b]});
  }
  state.decks.b=empty();
  return state;
}

export function normalizeSlots(slots) {
  const seen = new Set();
  return Array.from({length:5},(_,i)=>{
    const id = slots[i];
    if (!id || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
}

export function validateState(state, data) {
  assert(object(state) && Array.isArray(state.inventory), '보관함 형식 오류');
  const ids = new Set();
  for (const mon of state.inventory) {
    assert(object(mon) && typeof mon.id === 'string' && mon.id.length && !ids.has(mon.id)
      && (typeof mon.speciesId === 'string' || (mon.speciesId===null && typeof mon.legacyName==='string'))
      && typeof mon.alias === 'string' && (mon.legacyName===null || typeof mon.legacyName==='string')
      && (mon.legacyCritical===null || numeric(mon.legacyCritical))
      && (mon.critFinal===undefined || (numeric(mon.critFinal) && mon.critFinal>=100))
      && ['atk','crit','critDmg','passiveDamage','passiveChance'].every(key=>numeric(mon[key]))
      && (mon.passiveTrigger===undefined || ['start','afterAttack'].includes(mon.passiveTrigger))
      && (mon.passiveSeconds===undefined || (numeric(mon.passiveSeconds) && mon.passiveSeconds>0 && mon.passiveSeconds<=120))
      && mon.crit<=100 && mon.passiveChance<=100 && object(mon.attributes)
      && Object.entries(mon.attributes).every(([key,n])=>attributes.includes(key) && numeric(n)), '개체 능력치 또는 ID 오류');
    ids.add(mon.id);
  }
  const a = state.account;
  assert(object(a) && ['encyclopedia','owned','equipment','titleMultiplier','tamerMultiplier'].every(key=>numeric(a[key]))
    && ['titleOn','costumeOn','tamerOn'].every(key=>typeof a[key]==='boolean'), '계정 설정 오류');
  assert(['crestCourage','crestLight','crestPurity'].every(key=>a[key]===undefined||numeric(a[key]))
    && (a.crestPurity??0)<=100, '테이머 문장 설정 오류');
  assert(a.ownership===undefined||(object(a.ownership)
    && ['title','costume','tamer'].every(key=>a.ownership[key]===undefined||['','yes','no'].includes(a.ownership[key]))),
    '보유 상태 설정 오류');
  assert(a.effectOwnership===undefined||(object(a.effectOwnership)
    && Object.entries(a.effectOwnership).every(([id,entry])=>/^d[0-9]+$/.test(id)&&object(entry)
      && typeof entry.threeDigimon==='boolean'&&typeof entry.threeMedals==='boolean')),
    '디지몬별 보유 효과 설정 오류');
  function slotsValid(slots) {
    return Array.isArray(slots) && slots.length===5
      && slots.every(id=>id===null || ids.has(id))
      && slots.every((id,index)=>id===null || slots.indexOf(id)===index);
  }
  const d = state.decks;
  const presetIds = new Set();
  assert(object(d) && slotsValid(d.a) && slotsValid(d.b) && Array.isArray(d.presets), '덱 형식 또는 개체 참조 오류');
  for (const row of d.presets) {
    assert(object(row) && typeof row.id==='string' && row.id.length && !presetIds.has(row.id)
      && typeof row.name==='string' && row.name.trim() && slotsValid(row.slots), '덱 프리셋 오류');
    presetIds.add(row.id);
  }
  const s = state.settings;
  assert(object(s) && ['',...attributes].includes(s.boss) && ['add','multiply'].includes(s.stacking)
    && ['owned','equipment','allPending'].every(key=>typeof s[key]==='boolean')
    && object(s.ruleOverrides) && Object.values(s.ruleOverrides).every(value=>typeof value==='boolean')
    && Array.isArray(s.legacyEffects), '개인 계산 설정 오류');
  if (s.legacyEffects.length) validateData({...data,effects:[...data.effects,...s.legacyEffects]});
  return state;
}

const legacyNumber = (value, fallback=0) => value === '' || value==null ? fallback : Number(value);
export function migrateLegacy(old, data) {
  assert(object(old) && object(old.mons) && object(old.account), 'v0.5 백업 형식 오류');
  const state = defaults();
  const names = new Map(data.species.flatMap(row=>[row.name,...row.aliases].map(name=>[name,row.id])));
  const records = new Map();
  for (const [name,entry] of Object.entries(old.mons)) {
    assert(object(entry),'v0.5 개체 형식 오류');
    const mon = newMon(names.get(name) ?? null);
    Object.assign(mon,{legacyName:name,atk:legacyNumber(entry.atk),crit:legacyNumber(entry.crit),
      legacyCritical:legacyNumber(entry.critDmg,null),passiveDamage:legacyNumber(entry.passiveDamage),
      passiveChance:legacyNumber(entry.passiveChance)});
    for (const key of attributes) {
      const value = legacyNumber(entry.attrBonuses?.[key],null);
      if (value!==null) mon.attributes[key] = value;
    }
    records.set(name,mon.id);
    state.inventory.push(mon);
  }
  for (const key of Object.keys(state.account)) {
    if (old.account[key] !== undefined) state.account[key] = typeof state.account[key]==='boolean'
      ? old.account[key] : legacyNumber(old.account[key],state.account[key]);
  }
  const slots = list => {
    assert(Array.isArray(list) && list.length<=5 && list.every(name=>!name || records.has(name)),
      'v0.5 덱이 보관함에 없는 개체를 참조합니다.');
    return normalizeSlots(list.map(name=>records.get(name)));
  };
  state.decks.a = slots(old.slots ?? []);
  state.decks.presets = Object.entries(old.presets ?? {}).map(([name,list])=>({id:uid(),name,slots:slots(list)}));
  state.settings.boss = old.targetAttribute ?? '';
  state.settings.ruleOverrides = Object.fromEntries(Object.entries(old.rules ?? {})
    .filter(([key,value])=>/^\d+$/.test(key) && typeof value==='boolean')
    .map(([key,value])=>['r'+key.padStart(3,'0'),value]));
  const custom = Array.isArray(old.customRules) ? old.customRules : [];
  for (const [index, original] of custom.entries()) {
    const raw = {...original,...old.ruleEdits?.[original?.id]};
    if (!Array.isArray(raw.required) || !raw.required.every(name=>names.has(name))) continue;
    const required = {};
    for (const name of raw.required) {
      const id=names.get(name);
      required[id]=(required[id]??0)+(raw.required.length===1 ? Number(raw.copies??1) : 1);
    }
    const effect = {id:'legacy-'+index,name:raw.label,required,targets:null,kind:raw.kind,
      value:Number(raw.value),stacking:raw.kind==='flat'?'add':'settings',status:'pending',
      patch:'v0.5',source:'v0.5 사용자 정의',issue:'이전 백업에서 가져온 가정',
      defaultEnabled:old.rules?.[raw.id]??Boolean(raw.enabled)};
    try {
      validateData({...data,effects:[effect]});
      state.settings.legacyEffects.push(effect);
    } catch {
      // Unresolved references and unsupported values are kept in the original archive.
    }
  }
  // Retain the original document for rules and settings with ambiguous semantics.
  state.settings.legacyArchive = old;
  return validateState(state,data);
}

function resolveCorrectedSpecies(state, data) {
  if (!data.species.some(row=>row.id==='d198' && row.aliases.includes('휴몬(전회)'))) return state;
  for (const mon of state?.inventory ?? []) {
    if (mon?.speciesId==='d268') mon.speciesId='d198';
    if (mon?.speciesId==='d267') {
      mon.speciesId=null;
      mon.legacyName='스타몬(전회)';
    }
  }
  const settings=state?.settings;
  if (Array.isArray(settings?.legacyEffects)) {
    const retired=[];
    settings.legacyEffects=settings.legacyEffects.filter(effect=>{
      if (Object.hasOwn(effect.required??{},'d267') || effect.targets?.includes('d267')) {
        retired.push(effect);
        return false;
      }
      if (Object.hasOwn(effect.required??{},'d268')) {
        effect.required.d198=(effect.required.d198??0)+effect.required.d268;
        delete effect.required.d268;
      }
      if (effect.targets?.includes('d268')) {
        effect.targets=[...new Set(effect.targets.map(id=>id==='d268'?'d198':id))];
      }
      return true;
    });
    if (retired.length) settings.retiredSpeciesEffects=[...(settings.retiredSpeciesEffects??[]),...retired];
  }
  return state;
}

export function importBackup(json,data) {
  assert(object(json) && (json.version===1 || json.version===2),'지원하지 않는 백업 버전입니다.');
  return json.version===1 ? migrateLegacy(json.state,data) : validateState(resolveCorrectedSpecies(structuredClone(json.state),data),data);
}

export function backup(state) {
  return {version:2,exportedAt:new Date().toISOString(),state};
}

export function loadState(data, storage=localStorage) {
  const state = defaults();
  const pending = storage.getItem(prefix+'restore');
  if (pending) {
    const restored = importBackup(JSON.parse(pending),data);
    persist(restored,storage);
    storage.removeItem(prefix+'restore');
    return restored;
  }
  for (const key of parts) {
    const value = storage.getItem(prefix+key);
    if (value !== null) state[key] = JSON.parse(value);
  }
  if (parts.every(key=>storage.getItem(prefix+key)===null)) {
    const legacy = storage.getItem('digimon-raid-v01');
    if (legacy !== null) {
      const restored = migrateLegacy(JSON.parse(legacy),data);
      restore(restored,storage);
      return restored;
    }
  }
  return validateState(resolveCorrectedSpecies(state,data),data);
}

export function persist(state, storage=localStorage, keys=parts) {
  const changes = keys.map(key=>[key,JSON.stringify(state[key])])
    .filter(([key,json])=>storage.getItem(prefix+key)!==json);
  const staged = changes.length>1 && storage.getItem(prefix+'restore')===null;
  if (staged) storage.setItem(prefix+'restore',JSON.stringify(backup(state)));
  for (const [key,json] of changes) storage.setItem(prefix+key,json);
  if (staged) storage.removeItem(prefix+'restore');
}

export function restore(state, storage=localStorage) {
  storage.setItem(prefix+'restore',JSON.stringify(backup(state)));
  persist(state,storage);
  storage.removeItem(prefix+'restore');
}
