"""Rebuild the initial dataset from the three original attachments."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

cli = argparse.ArgumentParser()
for name in ('html', 'seed', 'hwpx'):
    cli.add_argument(name, type=Path)
cli.add_argument('--out', type=Path, default=Path('public/data'))
args = cli.parse_args()
seed = json.loads(args.seed.read_text())
assert seed == json.loads(re.search(r'<script id="seed"[^>]*>(.*?)</script>', args.html.read_text(), re.S)[1])
with ZipFile(args.hwpx) as source:
    root = ET.fromstring(source.read('Contents/section0.xml'))
lines = [node.text.strip() for node in root.iter() if node.tag.endswith('}t') and node.text and node.text.strip()]
start = lines.index('1. 디지몬 이름')
end = next(i for i, line in enumerate(lines) if line.startswith('2. 세트효과'))
fixes = {
    '루체몬:사탄모드': '루체몬:사탄 모드', '루체몬:폴라운모드': '루체몬:폴다운모드',
    '리레스몬': '리리스몬', '활제드라몬:드래곤모드': '황제드라몬: 드래곤 모드',
    '황제드라몬:드래곤모드': '황제드라몬: 드래곤 모드',
    '엑스브이몬몬(전회)': '엑스브이몬(전회)', '오파니몬 폴다운모드': '오파니몬:폴다운모드',
    '기루다몬': '가루다몬', '성숙시': '성숙기', '레이머 레벨': '테이머 레벨',
    '황금무사면': '황금무사몬', '휴몬(전회)': '츄몬(전회)'
}
def clean(value):
    for wrong, correct in fixes.items():
        value = value.replace(wrong, correct)
    return value

source_species = {}
for line in lines[start+1:end]:
    match = re.fullmatch(r'\d\) (\S+)종', line)
    if match:
        attribute = match[1]
    elif line.startswith('-'):
        stage = clean(line.strip('-'))
    else:
        source_species[clean(line)] = (attribute, stage)
source_rules = Counter(clean(line.lstrip('- ')) for line in lines[end+1:])
seed_rules = Counter(clean(row['label']) for row in seed['rules'])
print('HWPX only:', list((source_rules - seed_rules).elements()))
print('Seed only:', list((seed_rules - source_rules).elements()))
print('Species discrepancies:', [(row, source_species.get(clean(row['name']))) for row in seed['digimon']
    if source_species.get(clean(row['name'])) != (row['attribute'], row['stage'])])
print('HWPX only species:', sorted(source_species.keys() - {clean(row['name']) for row in seed['digimon']}))

version = '2026.12.06.1'
correction_patch = '2026.12.06.3'
database_version = '2026.12.07.4'
species = {}
def add(name, attribute=None, stage=None, status='pending', source='사용자 요청'):
    number = len(species) + 1
    if number >= 267:
        number += 2  # Retired IDs d267 and d268 remain reserved.
    record = dict(id=f'd{number:03}', name=name, aliases=[], attribute=attribute,
                  stage=stage, hits=[1, .1] if name=='황제드라몬:팔라딘모드' else [1],
                  special=None, patch=version, status=status, source=source)
    species[name] = record

for entry in seed['digimon']:
    add(clean(entry['name']), entry['attribute'], entry['stage'], 'source', 'HWPX / v0.5')
for name, attribute in [('가지몬','바이러스'),('머슈몬','바이러스'),('호크몬','프리')]:
    for form in (name, f'{name}(전회)'):
        add(form, attribute, source='HWPX 세트효과 목록 / 사용자 속성 확인. 성장단계 확인 대기')
        species[form]['patch'] = correction_patch
species['츄몬(전회)']['patch'] = correction_patch
for name, stage in [('에이션트볼케몬','궁극체'), ('쿼츠몬','초궁극체'), ('코테몬',None),
                    ('코테몬(전회)',None), ('무사몬(전회)',None), ('아수라몬(전회)',None),
                    ('무사몬',None), ('아수라몬',None), ('황금무사몬',None)]:
    if name not in species:
        add(name, stage=stage)
provided_attributes = {
    '에이션트볼케몬':'바이러스', '쿼츠몬':'프리', '아폴로몬:다크니스 모드':'바이러스',
    '플래티나워매몬':'바이러스', '황금무사몬':'바이러스', '코테몬':'데이터', '무사몬':'바이러스', '아수라몬':'백신',
}
user_patch = '2026.12.06.2'
dark_apollo = '아폴로몬:다크니스 모드'
if dark_apollo not in species:
    add(dark_apollo, stage='초궁극체', status='verified', source='사용자 확인 · 바이러스종 초궁극체')
species[dark_apollo]['aliases'].append('아폴로몬:다크니스모드')
for name, attribute in provided_attributes.items():
    if species[name]['attribute'] != attribute:
        species[name].update(attribute=attribute, patch=user_patch)
species[dark_apollo]['patch'] = '2026.12.07.1'
if '헤라클레스캅테리몬' not in species:
    add('헤라클레스캅테리몬', attribute='백신', source='사용자 제공 육성 상태 HWPX')
for name in ('황금무사몬', '헤라클레스캅테리몬'):
    record = species[name]
    record.update(stage='궁극체', status='verified', patch='2026.12.07.2',
                  source=record['source'] + ' · 성장단계 사용자 확인')
for name, attribute, stage in [
    ('가지몬','바이러스','성장기'), ('머슈몬','바이러스','성장기'),
    ('코테몬','데이터','성장기'), ('호크몬','프리','성장기'),
    ('무사몬','바이러스','성숙기'), ('아수라몬','백신','완전체'),
]:
    for form in (name, f'{name}(전회)'):
        species[form].update(attribute=attribute, stage=stage, status='verified',
                             patch='2026.12.07.3', source='사용자 확인 · 기본형과 전회형 동일 적용')
for gear_set, names in {
    'critical': ('메르크리몬', '네오묘티스몬:다크네스 모드1'),
    'damageReduction': ('에이션트볼케몬', '플래티나워매몬'),
    'none': ('루체몬', '루체몬:폴다운모드', '레베몬', '볼프몬', '블리자몬',
             '블리츠몬', '아그니몬', '챠크몬', '페어리몬'),
}.items():
    for name in names:
        species[name]['gearSet'] = gear_set
for wrong, correct in fixes.items():
    for name, record in species.items():
        if correct in name:
            record['aliases'].append(name.replace(correct, wrong))

effects = []
for raw in seed['rules']:
    label = clean(raw['label']).split('  (이하', 1)[0]
    required = [clean(name) for name in raw['required']]
    targets = []
    issue = None
    status = 'source'
    if raw['id'] == 26:
        label = label.replace('스타몬(전회)', '스카몬(전회)')
        required = ['스카몬(전회)']
    if raw['id'] == 130:
        required = [*required[:-1], '래피드몬(전회)', '메탈시드라몬']
        label = label.replace('래피드몬(전회) 메탈시드라몬','래피드몬(전회), 메탈시드라몬')
        issue = '원문 공통 주석에 따라 파티 전체 적용. 래피드몬(전회)과 메탈시드라몬은 각각 1마리'
    elif '계열(' in label:
        family = label.split('계열(', 1)[1].split(')', 1)[0].split('(')[0]
        targets = [name.strip() for name in family.split(',')]
        alternate_forms = [f'{name}(전회)' for name in targets if f'{name}(전회)' in species]
        targets += alternate_forms
        if alternate_forms and raw['id'] not in (35, 46):
            issue = '프리셋의 계열 공통 주석에 따라 동일 계열 전회 형태 포함'
    elif raw['id'] == 9:
        targets = ['로프몬','토리에몬','안티라몬','케루비몬(악)','로프몬(전회)','토리에몬(전회)','안티라몬(전회)']
    elif raw['id'] == 10:
        targets = ['로프몬','테리어몬','로프몬(전회)','테리어몬(전회)']
    elif raw['target'] == 'specific':
        targets = [required[0], f'{required[0]}(전회)']
    if raw['id'] == 149:
        label = label.replace('아구몬 계열', '파피몬 계열')
    if raw['id'] in (26, 27, 46, 117):
        status = 'verified'
    if issue is None and raw['target'] == 'party' and raw['kind'] == 'percent' and '파티' not in label:
        issue = '원문 공통 주석에 따라 파티 데미지로 해석'
    missing = [name for name in required+targets if name not in species]
    assert not missing, (raw, missing)
    if raw['id'] == 117:
        label = '플래티나워매몬 배치 시 데미지 10% 증가'
    if raw['id'] == 100:
        label = '알파몬, 알파몬:왕룡검 10%'
        targets = []
        status = 'verified'
        issue = '프리셋 공통 주석에 따라 파티 전체 적용'
    needs = Counter(required)
    if len(required)==1:
        needs[required[0]] = raw['copies']
    effects.append(dict(id=f'r{raw["id"]:03}', name=label,
        required={species[name]['id']: count for name,count in needs.items()},
        targets=[species[name]['id'] for name in targets] if targets else None,
        kind=raw['kind'], value=10 if raw['id']==100 else raw['value'], stacking='settings' if raw['kind']=='percent' else 'add',
        status=status, patch={26:'2026.12.06.9',27:correction_patch,130:'2026.12.06.8',100:'2026.12.06.7'}.get(raw['id'],'2026.12.06.8' if issue and issue.startswith('프리셋의 계열') else version), issue=issue, defaultEnabled=True,
        source='사용자 제공 세트효과 프리셋' if raw['id']==100 else ('사용자 정정 / HWPX' if status=='verified' else 'HWPX / v0.5')))

def effect(name, required, kind, value, targets=None):
    effects.append(dict(id=f'r{len(effects)+1:03}',name=name,
        required={species[key]['id']:value for key,value in required.items()},
        kind=kind,value=value,targets=[species[key]['id'] for key in targets] if targets else None,
        stacking='settings' if kind=='percent' else 'add',status='verified',patch=version,
        source='사용자 추가 규칙',issue=None,defaultEnabled=True))
for name, value in [('에이션트볼케몬',10),('쿼츠몬',15)]:
    effect(f'{name} 배치 시 데미지 {value}% 증가',{name:1},'percent',value)
family = ['코테몬','무사몬','아수라몬','황금무사몬']
reincarnated = [f'{name}(전회)' for name in family[:3]]
for name in [*reincarnated,'황금무사몬']:
    effect(f'{name} 1마리 배치 시 파티 추가 데미지 100',{name:1},'flat',100)
effect('코테몬 계열 데미지 5% 증가',dict.fromkeys(reincarnated,1),'percent',5,family)
effect('코테몬 3마리 배치 시 추가 데미지 15',{'코테몬':3},'flat',15,['코테몬','코테몬(전회)'])

effect(f'{dark_apollo} 배치 시 데미지 15% 증가',{dark_apollo:1},'percent',15)
effects[-1]['patch'] = user_patch

combat = dict(version=database_version, duration=120, criticalBase=130, delay=1, stages={
    stage: dict(gauge=gauge, maxActions=int(120//(100/gauge+1)), specialCount=0,
                specialCoefficient=None,specialMode='unknown',status='estimated')
    for stage,gauge in [('초궁극체',40),('궁극체',30),('완전체',25),('성숙기',40),('성장기',40),('아머체',40)]
})
args.out.mkdir(parents=True, exist_ok=True)
for key, data in [('species',list(species.values())),('effects',effects),('combat',combat)]:
    (args.out/f'{key}.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
