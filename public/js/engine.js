export const scenarios = [
  {name:'전체 효과 적용', owned:true, equipment:true},
  {name:'디지몬 보유효과 제외', owned:false, equipment:true},
  {name:'장비 보유효과 제외', owned:true, equipment:false},
  {name:'두 보유효과 제외', owned:false, equipment:false},
];
const sum = list => list.reduce((total, value) => total + value, 0);
const product = list => list.reduce((total, value) => total * value, 1);
const fraction = percent => Math.min(100,Math.max(0,percent))/100;
export const multiplier = percent => 1 + percent/100;

export function attackCounts(species, combat) {
  const stage = combat.stages[species?.stage];
  const special = species?.special ?? stage;
  const actions = stage?.maxActions ?? 0;
  const counted = Boolean(stage && special && special.specialMode !== 'unknown'
    && special.specialCoefficient !== null);
  const attacks = counted ? Math.min(special.specialCount, special.specialMode === 'replace' ? actions : 120) : 0;
  const normal = actions - (counted && special.specialMode === 'replace' ? attacks : 0);
  const hits = species?.hits ?? [1];
  return { normal, special:attacks, coefficient:counted ? special.specialCoefficient : null,
    normalHits:normal*hits.length, hitWeights:hits, hitFactor:sum(hits), stageKnown:Boolean(stage),
    status:stage?.status ?? 'pending' };
}

export const isAutomaticEffect = effect => ['verified','source'].includes(effect.status);

export function evaluateRules(team, effects, settings, species) {
  const counts = new Map();
  for (const mon of team) counts.set(mon.speciesId,(counts.get(mon.speciesId) ?? 0)+1);
  return effects.map(effect => {
    const missing = Object.entries(effect.required)
      .filter(([id,count]) => (counts.get(id) ?? 0) < count)
      .map(([id,count]) => `${species.get(id)?.name ?? id} ${counts.get(id) ?? 0}/${count}`);
    const enabled = isAutomaticEffect(effect) || (settings.ruleOverrides[effect.id]
      ?? (settings.allPending || effect.defaultEnabled));
    return {...effect,enabled,missing,active:enabled && !missing.length};
  });
}

export function resolveTeam(slots, inventory) {
  const records = new Map(inventory.map(mon=>[mon.id,mon]));
  return [...new Set(slots)].filter(id=>records.has(id)).map(id=>records.get(id));
}

function setMultiplier(effects, mode) {
  const add = [];
  const multiply = [];
  for (const effect of effects) {
    const stacking = effect.stacking === 'settings' ? mode : effect.stacking;
    (stacking === 'add' ? add : multiply).push(effect.value);
  }
  return multiplier(sum(add))*product(multiply.map(multiplier));
}

// Keep UI and engine explicit about representable results.
function checked(number) {
  if (!Number.isFinite(number)) throw Error('계산 범위를 벗어났습니다.');
  return number;
}

function attackTimes(counts, duration) {
  const actions = counts.normal+counts.special;
  return Array.from({length:actions},(_,i)=>duration*(i+1)/actions);
}

function passiveMultipliers(mon, times, sources, probability) {
  const isStart=mon.passiveTrigger!=='afterAttack';
  const start=isStart ? multiplier(probability(mon.passiveChance)*mon.passiveDamage) : 1;
  if (!times.length) return {passive:mon.passiveSeconds===undefined?start:1,partyPassive:1};
  let combined=0;
  let partyTotal=0;
  for (const time of times) {
    const party=product(sources.map(({mon:source,times:triggers})=>{
      const seconds=source.passiveSeconds??30;
      // Simultaneous attacks use the buffs active before that instant.
      const attempts=triggers.filter(trigger=>trigger<time && time-trigger<seconds).length;
      const active=1-(1-probability(source.passiveChance))**attempts;
      return multiplier(active*source.passiveDamage);
    }));
    const startsActive=mon.passiveSeconds===undefined || time<mon.passiveSeconds;
    combined+=party*(startsActive?start:1);
    partyTotal+=party;
  }
  return {passive:combined/times.length,partyPassive:partyTotal/times.length};
}

function damageIndex(single,flat,counts) {
  return (single*counts.hitFactor+flat)*counts.normal + single*counts.special*(counts.coefficient??0);
}

export function effectContributions(row) {
  return row.factors.map(([name,factor],index)=>{
    const withoutFactor=product(row.factors.filter((_,i)=>i!==index).map(([,value])=>value));
    const without=row.index===null ? null : damageIndex(row.mon.atk*withoutFactor,row.flat,row.counts);
    return {name,factor,change:Number.isFinite(without)?row.index-without:null};
  });
}

export function calculate(data, state, slots, scenario, probability=fraction) {
  const species = new Map(data.species.map(row=>[row.id,row]));
  const team = resolveTeam(slots,state.inventory);
  const effects = evaluateRules(team,[...data.effects,...state.settings.legacyEffects],state.settings,species);
  const active = effects.filter(effect=>effect.active);
  const account = state.account;
  const owned = scenario.owned ? multiplier(account.owned) : 1;
  const equipment = scenario.equipment ? multiplier(account.equipment) : 1;
  const encyclopedia = multiplier(account.encyclopedia);
  const title = (scenario.title ?? account.titleOn) ? account.titleMultiplier : 1;
  const costume = account.costumeOn ? 1.02 : 1;
  const tamer = (scenario.tamer ?? account.tamerOn) ? account.tamerMultiplier : 1;
  const accountFactor = encyclopedia*title*costume*tamer;
  const attacks = team.map(mon=>{
    const counts=attackCounts(species.get(mon.speciesId),data.combat);
    return {mon,counts,times:attackTimes(counts,data.combat.duration)};
  });
  const sources=attacks.filter(({mon,times})=>mon.passiveTrigger==='afterAttack'
    && mon.passiveChance && mon.passiveDamage && times.length);
  const rows = attacks.map(({mon,counts,times}) => {
    const meta = species.get(mon.speciesId);
    const applicable = active.filter(effect=>effect.targets===null || effect.targets.includes(mon.speciesId));
    const set = setMultiplier(applicable.filter(effect=>effect.kind==='percent'),state.settings.stacking);
    const flat = sum(applicable.filter(effect=>effect.kind==='flat').map(effect=>effect.value));
    const attribute = (mon.attributes[state.settings.boss] ?? 100)/100;
    const {passive,partyPassive}=passiveMultipliers(mon,times,sources,probability);
    const criticalFinal = mon.critFinal ?? (mon.legacyCritical===null ? data.combat.criticalBase+mon.critDmg : 100);
    const critical = 1+probability(mon.crit)*(criticalFinal/100-1);
    const factors=[['디지몬 보유효과',owned],['장비 보유효과',equipment],['도감 AP',encyclopedia],
      ['칭호',title],['탐험가 의상',costume],['테이머 레벨',tamer],['속성 강화',attribute],
      ['배치효과',set],['패시브 기대값',passive],['크리티컬 기대값',critical]];
    const single = checked(mon.atk*owned*equipment*accountFactor*attribute*set*passive*critical);
    const attack = checked(single*counts.hitFactor+flat);
    const index = counts.stageKnown ? checked(damageIndex(single,flat,counts)) : null;
    return {mon,name:meta?.name ?? mon.legacyName,owned,equipment,encyclopedia,accountFactor,
      attribute,set,flat,appliedEffects:applicable,passive,partyPassive,critical,criticalFinal,factors,counts,single,attack,index};
  });
  const total = rows.some(row=>row.index===null) ? null : checked(sum(rows.map(row=>row.index)));
  return {rows,effects,active,total};
}

export function calculateRange(data,state,slots,scenario) {
  return {
    expected:calculate(data,state,slots,scenario),
    minimum:calculate(data,state,slots,scenario,percent=>Number(fraction(percent)===1)),
    maximum:calculate(data,state,slots,scenario,percent=>Number(fraction(percent)>0)),
  };
}

export function compare(a,b) {
  const left = new Set(a.active.map(effect=>effect.id));
  const right = new Set(b.active.map(effect=>effect.id));
  const comparable = a.total!==null && b.total!==null;
  return {difference:comparable ? b.total-a.total : null,
    relative:comparable && a.total ? (b.total/a.total-1)*100 : null,
    gained:b.active.filter(effect=>!left.has(effect.id)), lost:a.active.filter(effect=>!right.has(effect.id))};
}

export function simulate(current, two, three) {
  const growth = two*Math.log1p(.02)+three*Math.log1p(.03);
  const relative = Math.expm1(growth);
  const increase = checked((100+current)*relative);
  return {total:checked(current+increase), increase, relative:checked(relative*100)};
}
