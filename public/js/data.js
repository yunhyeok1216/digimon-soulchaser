export const attributes = ['백신', '데이터', '바이러스', '프리'];
export const stages = ['성장기', '성숙기', '완전체', '궁극체', '초궁극체', '아머체'];
export const ko = new Intl.Collator('ko');
export const byName = (a, b) => ko.compare(a.name, b.name);
export const statuses = {verified:'요청 확정', source:'원본 대조', pending:'검증 대기', estimated:'추정'};
export const MAX = 1e60;
export const numeric = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX;
export const integer = value => Number.isSafeInteger(value) && value >= 0;
export const assert = (condition, message) => { if (!condition) throw Error(message); };
const text = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value)
  && !['__proto__', 'constructor', 'prototype'].includes(value);

function validSpecial(rule) {
  return object(rule) && integer(rule.specialCount) && rule.specialCount <= 120
    && (rule.specialCoefficient === null || numeric(rule.specialCoefficient))
    && ['unknown', 'replace', 'additional'].includes(rule.specialMode)
    && (!rule.specialCount || rule.specialMode === 'unknown' || rule.specialCoefficient !== null);
}

export function validateData({ species, effects, combat }) {
  assert(Array.isArray(species) && Array.isArray(effects) && object(combat), '공용 데이터 형식 오류');
  const known = new Set();
  const names = new Set();
  for (const row of species) {
    assert(row && id(row.id) && !known.has(row.id) && text(row.name) && !names.has(row.name), '디지몬 ID 또는 이름 중복·누락');
    assert(Array.isArray(row.aliases) && row.aliases.every(text)
      && (row.attribute === null || attributes.includes(row.attribute))
      && (row.stage === null || stages.includes(row.stage)) && Object.hasOwn(statuses,row.status)
      && text(row.patch) && text(row.source) && Array.isArray(row.hits)
      && row.hits.length > 0 && row.hits.length <= 20 && row.hits.every(numeric)
      && (row.special === null || validSpecial(row.special)), `디지몬 데이터 오류 · ${row.name}`);
    known.add(row.id);
    names.add(row.name);
  }
  const effectIds = new Set();
  for (const row of effects) {
    assert(row && id(row.id) && !effectIds.has(row.id) && text(row.name) && text(row.patch)
      && text(row.source) && Object.hasOwn(statuses,row.status) && ['percent','flat'].includes(row.kind)
      && numeric(row.value) && typeof row.defaultEnabled === 'boolean'
      && (row.issue === null || text(row.issue))
      && (row.kind === 'flat' ? row.stacking === 'add' : ['settings','add','multiply'].includes(row.stacking))
      && object(row.required) && Object.keys(row.required).length > 0
      && Object.entries(row.required).every(([key,count]) => known.has(key) && integer(count) && count > 0)
      && Object.values(row.required).reduce((sum,count)=>sum+count,0) <= 5
      && (row.targets === null || (Array.isArray(row.targets) && row.targets.length
        && new Set(row.targets).size === row.targets.length && row.targets.every(key => known.has(key)))),
    `세트효과 데이터 또는 참조 오류 · ${row?.name ?? ''}`);
    effectIds.add(row.id);
  }
  assert(text(combat.version) && combat.duration === 120 && numeric(combat.criticalBase)
    && combat.criticalBase >= 100 && numeric(combat.delay) && object(combat.stages), '전투 설정 오류');
  for (const stage of stages) {
    const rule = combat.stages[stage];
    assert(validSpecial(rule) && integer(rule.maxActions) && rule.maxActions <= 120
      && numeric(rule.gauge) && Object.hasOwn(statuses,rule.status)
      && (rule.specialMode !== 'replace' || rule.specialCount <= rule.maxActions), `성장단계 규칙 오류 · ${stage}`);
  }
  return {species,effects,combat};
}

export async function loadData() {
  const keys = ['species','effects','combat'];
  const results = await Promise.all(keys.map(async key => {
    const response = await fetch(new URL(`../data/${key}.json`, import.meta.url));
    if (!response.ok) throw Error(`공용 데이터 로드 실패 · ${key}`);
    return [key, await response.json()];
  }));
  return validateData(Object.fromEntries(results));
}
