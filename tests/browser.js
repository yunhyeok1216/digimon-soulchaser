import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');

const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css',
  '.png':'image/png','.webmanifest':'application/manifest+json'};
const initial=await readFile('dist/data/combat.json','utf8');
const speciesCount=JSON.parse(await readFile('dist/data/species.json','utf8')).length;
const worker=await readFile('dist/sw.js','utf8');
let updated=false, useFixture=true;
const server=createServer(async (req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const app=pathname.startsWith('/raid/');
  const local=app?pathname.slice(6)||'index.html':pathname.slice(1);
  const root=resolve(app?'dist':'.');
  const file=resolve(root,local);
  try {
    assert.ok(file.startsWith(root+'/'));
    let bytes=await readFile(file);
    if (app && useFixture && local==='data/standard-attack.json') {
      const rows=JSON.parse(await readFile('dist/data/species.json','utf8')).slice(0,6);
      bytes=JSON.stringify({version:'test',records:rows.map((s,index)=>({speciesId:s.id,role:'딜러',status:'verified',patch:'test',source:'fixture',direct:{origin:100+index}}))});
    }
    if (updated && local==='data/combat.json') bytes=JSON.stringify({...JSON.parse(initial),version:'test-update'});
    if (updated && local==='sw.js') bytes=worker.replace(/const cacheName = prefix \+ '([^']+)'/,"const cacheName = prefix + '$1-update'");
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  const origin=`http://127.0.0.1:${server.address().port}`;
  const errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
  await page.goto(origin+'/raid/');
  await page.getByRole('heading',{name:'레이드 덱 계산기'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'보관함 열기 ↗',exact:true}).click();
  for (const [species,alias,atk] of [['아구몬','첫 개체','100'],['쿼츠몬','둘째 개체','250']]) {
    await page.getByRole('button',{name:'디지몬 등록'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('종류').fill(species);
    await dialog.getByLabel('개체 별칭').fill(alias);
    await dialog.getByLabel('공격력',{exact:true}).fill(atk);
    const finalCritical=dialog.getByLabel('최종 크리티컬 데미지 (%)');
    assert.equal(await finalCritical.inputValue(),'130');
    await finalCritical.fill('176');
    const trigger=dialog.getByLabel('패시브 발동 조건');
    const duration=dialog.getByLabel('패시브 지속 시간 (초)');
    assert.equal(await trigger.inputValue(),'start');
    assert.equal(await duration.inputValue(),'30');
    if(species==='쿼츠몬'){
      await trigger.selectOption('afterAttack');
      await duration.fill('45');
      await dialog.getByLabel('패시브 데미지 증가 (%)').fill('7');
      await dialog.getByLabel('패시브 발동 확률 (%)').fill('60');
    }
    await dialog.getByRole('button',{name:'저장',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  }
  await page.getByRole('link',{name:'계정 설정',exact:true}).click();
  await page.getByRole('heading',{name:'테이머 문장',exact:true}).waitFor();
  assert.equal(await page.getByRole('checkbox',{name:/칭호 추가 적용|테이머 레벨 추가 적용|탐험가 의상 적용/}).count(),0);
  assert.equal(await page.locator('.ownership-table tbody tr').count(),16);
  assert.equal(await page.getByLabel('용기 · 데미지 증가 (%)',{exact:true}).inputValue(),'0');
  assert.equal(await page.getByLabel('칭호 보유 상태',{exact:true}).count(),0);
  await page.getByLabel('용기 · 데미지 증가 (%)',{exact:true}).fill('72');
  await page.getByLabel('빛 · 크리티컬 데미지 증가 (%p)',{exact:true}).fill('47');
  await page.getByLabel('순수 · 크리티컬 확률 증가 (%p)',{exact:true}).fill('24');
  await page.getByLabel('칭호 능력치 배율',{exact:true}).fill('2.2');
  await page.getByRole('checkbox',{name:'아폴로몬:다크니스 모드 메달 3개 보유',exact:true}).check();
  await page.getByLabel('디지몬 보유 데미지 증가 (%)').fill('200000000000000');
  await page.getByLabel('장비 보유 데미지 증가 (%)').fill('200');
  await page.getByRole('button',{name:'계정 설정 저장'}).click();
  assert.equal(await page.getByLabel('칭호 능력치 배율',{exact:true}).inputValue(),'2.2');
  assert.ok(await page.getByRole('checkbox',{name:'아폴로몬:다크니스 모드 메달 3개 보유',exact:true}).isChecked());
  assert.equal(await page.getByRole('checkbox',{name:'아폴로몬:다크니스 모드 3마리 보유',exact:true}).isChecked(),false);
  await page.getByRole('link',{name:'레이드 계산',exact:true}).click();
  const slot=page.getByLabel('덱 슬롯 1',{exact:true});
  await slot.waitFor();
  const values=await slot.locator('option').evaluateAll(items=>['첫 개체','둘째 개체'].map(alias=>items.find(item=>item.textContent.includes(alias)).value));
  assert.equal(values.length,2);
  await slot.selectOption(values[0]);
  assert.equal(await page.getByLabel('덱 슬롯 2',{exact:true}).locator('option').count(),2);
  assert.equal(await page.getByLabel('덱 슬롯 1',{exact:true}).count(),1);
  await page.locator('summary').getByText('전체 효과 적용',{exact:true}).waitFor();
  await page.locator('.result-grid').getByRole('heading',{name:'디지몬·장비 보유효과 모두 제외'}).waitFor();
  await page.getByText(/120초 동안 추정 최대 공격 횟수를 채운 경우/).waitFor();
  assert.equal(await page.getByRole('heading',{name:'디지몬별 배율 내역'}).count(),0);
  assert.equal(await page.getByLabel('칭호·테이머 레벨 적용 비교').count(),0);
  await page.getByLabel('배치효과 % 합산 방식').waitFor();
  assert.equal(await page.getByLabel('고정 추가 피해').count(),0);
  assert.equal(await page.getByLabel(/덱 [AB] 슬롯/).count(),0);
  const attackTable=page.getByLabel('공격 지표 표');
  await attackTable.locator('tbody tr').first().waitFor();
  assert.equal(await attackTable.locator('tbody tr').count(),1);
  const totals=await page.locator('.result-grid strong').allTextContents();
  assert.equal(totals.length,2);
  assert.equal(await page.locator('.result-grid .result-range').count(),2);
  assert.match(await attackTable.locator('.result-range').first().innerText(),/^최소 .* ~ 최대 /);
  assert.equal(totals[1],'3,400');
  assert.match(totals[0],/^\d{1,3}(,\d{3}){5,}(\.\d+)?$/);
  page.once('dialog',dialog=>dialog.accept('첫 번째 레이드'));
  await page.getByRole('button',{name:'현재 덱 새로 저장'}).click();
  await slot.selectOption(values[1]);
  const effectList=page.locator('details').filter({has:page.locator('summary').getByText('전체 효과 적용',{exact:true})});
  await effectList.getByText('쿼츠몬 배치 시 데미지 15% 증가',{exact:true}).waitFor();
  page.once('dialog',dialog=>dialog.accept('두 번째 레이드'));
  await page.getByRole('button',{name:'현재 덱 새로 저장'}).click();
  await page.getByRole('link',{name:'덱 보관함 열기'}).click();
  await page.getByRole('heading',{name:'두 번째 레이드',exact:true}).waitFor();
  const secondDeck=page.locator('section').filter({has:page.getByRole('heading',{name:'두 번째 레이드',exact:true})});
  await secondDeck.locator('summary').click();
  await secondDeck.getByText('쿼츠몬 배치 시 데미지 15% 증가',{exact:true}).waitFor();
  const firstDeck=page.locator('section').filter({has:page.getByRole('heading',{name:'첫 번째 레이드',exact:true})});
  await firstDeck.getByRole('button',{name:'불러오기'}).click();
  await page.waitForFunction(id=>document.querySelector('[aria-label="덱 슬롯 1"]')?.value===id,values[0]);
  const numbers=await page.locator('.result-grid strong').allTextContents();
  await page.reload();
  await page.getByRole('heading',{name:'레이드 덱 계산기'}).waitFor();
  assert.deepEqual(await page.locator('.result-grid strong').allTextContents(),numbers);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'배치효과',exact:true}).click();
  await page.getByRole('heading',{name:'배치효과',exact:true}).waitFor();
  assert.equal(await page.locator('#view input[type=checkbox], #view select').count(),0);
  await page.getByRole('searchbox',{name:'효과 검색'}).fill('가오몬 계열');
  await page.getByText('조건 · 가오몬(전회) ×1, 가오가몬(전회) ×1, 마하가오가몬(전회) ×1').waitFor();
  await page.getByRole('link',{name:'저장 · 백업',exact:true}).click();
  const saved=page.waitForEvent('download');
  await page.getByRole('button',{name:'현재 데이터 JSON 백업'}).click();
  const path=await (await saved).path();
  await page.locator('input[type=file]').setInputFiles(path);
  await page.getByText(/검증 완료 · 디지몬 2개/).waitFor();
  console.log('Saved and validated browser backup');
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(origin+'/raid/#raid');
  await page.getByRole('heading',{name:'레이드 덱 계산기'}).waitFor();
  assert.deepEqual(await page.locator('.result-grid strong').allTextContents(),numbers);
  await context.setOffline(false);
  console.log('Verified offline reload');
  updated=true;
  await page.evaluate(async()=>{
    const changed=new Promise(done=>navigator.serviceWorker.addEventListener('controllerchange',done,{once:true}));
    const registration=await navigator.serviceWorker.ready;
    await registration.update();
    await Promise.race([changed,new Promise((_,reject)=>setTimeout(()=>reject(Error('PWA update did not activate')),10000))]);
  });
  await page.reload();
  await page.getByText(/DB test-update/).waitFor();
  assert.deepEqual(await page.locator('.result-grid strong').allTextContents(),numbers);
  const cacheNames=await page.evaluate(()=>caches.keys());
  assert.equal(cacheNames.filter(key=>key.startsWith('soulchaser-raid-')).length,1);
  await page.goto(origin+'/tools/admin.html');
  await page.getByRole('button',{name:'전체 데이터 검사'}).click();
  await page.getByText(new RegExp(`검사 완료 · 디지몬 ${speciesCount}종`)).waitFor();
  await page.getByLabel('이름',{exact:true}).fill('테스트 디지몬');
  await page.getByRole('button',{name:'검증 및 반영'}).click();
  await page.getByText(/편집 내용을 반영/).waitFor();
  await page.getByRole('button',{name:'전체 데이터 검사'}).click();
  await page.getByText(new RegExp(`검사 완료 · 디지몬 ${speciesCount+1}종`)).waitFor();
  await page.setViewportSize({width:1440,height:900});
  await page.goto(origin+'/raid/');
  await page.getByRole('heading',{name:'레이드 덱 계산기'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'보관함',exact:true}).click();
  for (const name of ['알파몬','알파몬:왕룡검']) {
    await page.getByRole('button',{name:'디지몬 등록'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('종류').fill(name);
    await dialog.getByLabel('공격력',{exact:true}).fill('100');
    await dialog.getByRole('button',{name:'저장',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  }
  await page.getByRole('link',{name:'레이드 계산',exact:true}).click();
  await page.getByLabel('덱 슬롯 1',{exact:true}).selectOption({label:'알파몬 · 공격 100'});
  await page.getByLabel('덱 슬롯 2',{exact:true}).selectOption({label:'알파몬:왕룡검 · 공격 100'});
  await page.getByLabel('덱 슬롯 3',{exact:true}).selectOption(values[0]);
  const alphaEffect='알파몬, 알파몬:왕룡검 10%';
  const alphaEntry=effectList.getByRole('listitem').filter({hasText:alphaEffect});
  await alphaEntry.getByText('적용 대상 · 파티 전체',{exact:true}).waitFor();
  assert.equal(await alphaEntry.count(),1);
  await effectList.getByText('적용 대상 · 파티 전체',{exact:true}).first().waitFor();
  assert.equal(await attackTable.getByText(alphaEffect,{exact:true}).count(),0);
  for (const name of ['알파몬','알파몬:왕룡검']) {
    const row=attackTable.getByRole('row').filter({has:page.getByRole('rowheader',{name,exact:true})});
    assert.equal(await row.locator('td .expected-value').first().innerText(),'840,000,000,000,420');
  }
  await page.getByLabel('덱 슬롯 2',{exact:true}).selectOption('');
  await alphaEntry.waitFor({state:'detached'});
  const savedRaid=await page.evaluate(()=>localStorage.getItem('soulchaser.raid.v2.inventory'));
  const records=JSON.parse(await readFile('dist/data/species.json','utf8')).slice(0,6);
  await page.getByRole('link',{name:'미래 육성 덱',exact:true}).click();
  await page.getByRole('group',{name:'편성 후보',exact:true}).waitFor();
  const fillGroup=page.getByRole('group',{name:'빈자리 채우기',exact:true});
  const fillStage=fillGroup.getByLabel('빈자리에 넣을 디지몬의 육성 단계',{exact:true});
  assert.equal(await fillGroup.getByRole('button',{name:'빈자리 추천',exact:true}).count(),1);
  assert.equal(await fillStage.inputValue(),'s0');
  assert.equal(await page.getByLabel('배치효과 중첩',{exact:true}).count(),0);
  assert.equal(await page.getByRole('link',{name:'추천',exact:true}).count(),0);
  await page.getByRole('button',{name:'후보 1 삭제',exact:true}).click();
  for(const [i,mon] of records.entries()){
    await page.getByRole('button',{name:'+ 디지몬 추가',exact:true}).click();
    const input=page.getByLabel('디지몬 후보 '+(i+1),{exact:true});
    await input.fill(mon.name);
    await input.press('Tab');
  }
  await page.getByLabel('후보 6 고정',{exact:true}).check();
  await page.reload();
  assert.equal(await page.getByLabel('디지몬 후보 6',{exact:true}).inputValue(),records[5].name);
  assert.ok(await page.getByLabel('후보 6 고정',{exact:true}).isChecked());
  assert.equal(await page.getByRole('checkbox',{name:/^후보 \d+ 고정$/}).count(),6);
  await page.getByRole('checkbox',{name:'등록한 편성 후보에서만 빈자리 채우기',exact:true}).check();
  assert.equal(await fillStage.count(),0);
  await page.getByRole('button',{name:'빈자리 추천',exact:true}).click();
  const ownTeam=page.locator('details[open]').filter({hasText:/1위 · 120초 공격 지표/});
  await ownTeam.getByText(new RegExp(records[5].name.replace('(전회)','\\(전회\\)')+'.*고정')).waitFor();
  assert.equal(await ownTeam.locator('li').count(),5);
  for(const line of await ownTeam.locator('li').allTextContents()){
    assert.ok(records.some(mon=>line.startsWith(mon.name+' · ')));
  }
  await page.getByLabel('후보 6 고정',{exact:true}).uncheck();
  await page.getByRole('button',{name:'빈자리 추천',exact:true}).click();
  await ownTeam.locator('li').first().waitFor();
  assert.equal(await ownTeam.getByText(/ · 고정$/).count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('soulchaser.raid.v2.inventory')),savedRaid);
  await page.goto(origin+'/tools/future-admin.html');
  await page.getByRole('button',{name:'개별 행 추가'}).click();
  const lastAdminRow=page.locator('#future-admin tbody tr').last();
  await lastAdminRow.getByLabel('이름 또는 ID',{exact:true}).fill('아구몬');
  await lastAdminRow.getByLabel('역할',{exact:true}).selectOption('딜러');
  await lastAdminRow.getByLabel('태초 공격력',{exact:true}).fill('100');
  await lastAdminRow.getByLabel('출처',{exact:true}).fill('테스트 실측');
  await lastAdminRow.getByLabel('패치',{exact:true}).fill('test');
  await page.getByRole('button',{name:'검사 및 환산 미리 보기'}).click();
  const standardCount=JSON.parse(await readFile('dist/data/standard-attack.json','utf8')).records.length;
  await page.getByText('검사 완료 · '+(standardCount+1)+'종',{exact:true}).waitFor();
  await page.getByRole('checkbox',{name:/공용 데이터로 내보내는 것을 승인/}).check();
  const exported=page.waitForEvent('download');
  await page.getByRole('button',{name:'승인한 공용 공격력 JSON 내보내기'}).click();
  assert.equal((await exported).suggestedFilename(),'standard-attack.json');
  useFixture=false;
  const actual=await browser.newPage({viewport:{width:390,height:844}});
  await actual.goto(origin+'/raid/#future');
  await actual.getByLabel('백신 보스 · 플래티나워매몬 속성 배율 (%)').fill('70');
  await actual.getByLabel('백신 보스 · 플래티나워매몬 속성 배율 (%)').press('Tab');
  await actual.getByRole('checkbox',{name:/크리티컬 장비 6세트/}).check();
  await actual.getByLabel('동일 디지몬 최대 편성 수',{exact:true}).selectOption('1');
  await actual.getByRole('button',{name:'보스별 추천 덱 찾기'}).click();
  for(const boss of ['백신','바이러스','데이터']){
    await actual.getByRole('heading',{name:boss+' 기본 레이드'}).waitFor({timeout:60000});
    await actual.getByRole('heading',{name:boss+' 클랜 레이드'}).waitFor();
  }
  assert.equal(await actual.getByText(/플래티나워매몬 현재 .*교체 기준/).count(),3);
  for(const card of await actual.locator('.boss-comparison > section:first-child').all()){
    assert.equal(await card.getByText('플래티나워매몬',{exact:true}).count(),0);
  }
  assert.equal(await actual.getByText(/플래티나워매몬 현재 70%/).count(),1);
  for(const width of [390,1440]){
    await actual.setViewportSize({width,height:844});
    const [basic,clan]=await actual.locator('.boss-comparison').first().locator(':scope > section').evaluateAll(cards=>
      cards.map(card=>({x:card.offsetLeft,y:card.offsetTop})));
    assert.ok(width===390?clan.y>basic.y:clan.x>basic.x&&clan.y===basic.y);
  }
  const vaccineRaid=actual.locator('.boss-comparison > section').filter({
    has:actual.getByRole('heading',{name:'백신 기본 레이드',exact:true})
  });
  await vaccineRaid.getByText('공격 기여도가 같은 디지몬',{exact:true}).waitFor();
  await vaccineRaid.getByText(/^(?=.*샤우트몬X7슈페리올모드)(?=.*파피몬-우정의유대-).*=/).waitFor();
  assert.equal(await vaccineRaid.getByText(/한 자리 교체|제외 .*추가/).count(),0);
  for(const card of await actual.locator('.boss-comparison > section').all()){
    const alternatives=await card.locator('.boss-alternative > strong').allTextContents();
    if(!alternatives.length)await card.getByText('3% 이내 대체 덱 없음',{exact:true}).waitFor();
    assert.ok(alternatives.every(text=>!text.includes('%')||Number(text.match(/([\d.]+)%/)[1])<=3));
  }
  const vaccineClan=actual.locator('.boss-comparison > section').filter({
    has:actual.getByRole('heading',{name:'백신 클랜 레이드',exact:true})
  });
  const ordinaryRose=vaccineClan.locator('.boss-alternative li').filter({hasText:/^로제몬일반체$/});
  await ordinaryRose.first().waitFor();
  assert.equal(await actual.getByText(/오메가몬 조합|알파몬 조합|벨페몬 대신/).count(),0);
  const diversityPanel=actual.locator('section').filter({has:actual.getByRole('heading',{name:'다양한 대안 덱 순위'})});
  for(const label of ['필수 디지몬','제외 디지몬']){
    await diversityPanel.getByLabel(label+' 1',{exact:true}).fill('오메가몬alter-S');
    await diversityPanel.getByRole('button',{name:'+ '+label+' 추가',exact:true}).click();
    assert.equal(await diversityPanel.getByLabel(label+' 1',{exact:true}).inputValue(),'오메가몬alter-S');
    await diversityPanel.getByLabel(label+' 2',{exact:true}).fill('밀레니엄몬');
    await diversityPanel.getByRole('button',{name:label+' 1 삭제',exact:true}).click();
    assert.equal(await diversityPanel.getByLabel(label+' 1',{exact:true}).inputValue(),'밀레니엄몬');
    await diversityPanel.getByLabel(label+' 1',{exact:true}).fill('');
  }
  await actual.getByRole('button',{name:'대안 덱 순위 찾기'}).click();
  await actual.getByText(/^1위 대안 · /).waitFor({timeout:60000});
  assert.equal(await actual.getByText(/^30위 대안 · /).count(),1);
  const deckSearch=actual.getByRole('searchbox',{name:'대안 결과에서 디지몬 찾기'});
  await deckSearch.fill('오메가몬 alter-s');
  await actual.locator('summary').getByText(/^오메가몬alter-S 포함 최강 덱/).waitFor();
  await deckSearch.fill('없는 디지몬');
  await actual.getByText('순위 덱 0개 · 디지몬별 최강 덱 0개',{exact:true}).waitFor();
  await deckSearch.fill('');
  assert.equal(await actual.getByText(/^30위 대안 · /).count(),1);
  await actual.getByText('디지몬별 포함 최강 덱',{exact:true}).click();
  await actual.locator('summary').getByText(/^오메가몬alter-S · /).waitFor();
  const personal=actual.getByLabel('디지몬 후보 1',{exact:true});
  await personal.fill('아구몬(전회)');
  await personal.press('Tab');
  await actual.getByText('현재 공격력으로 개인 역산',{exact:true}).click();
  await actual.getByLabel('현재 표시 공격력',{exact:true}).fill('11777');
  await actual.getByLabel('괄호 안 장비 보정',{exact:true}).fill('20');
  await actual.getByLabel('현재 육성 단계',{exact:true}).selectOption('s0');
  await actual.getByLabel('역할',{exact:true}).selectOption('딜러');
  await actual.getByRole('button',{name:'개인 역산 저장'}).click();
  await actual.getByText(/태초 9레벨 299\.923/).waitFor();
  const bossNav=actual.getByRole('navigation',{name:'추천 보스'});
  for(const boss of ['백신','데이터','바이러스']){
    const button=bossNav.getByRole('button',{name:boss+' 보스',exact:true});
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
  }
  await actual.getByLabel('동일 디지몬 최대 편성 수',{exact:true}).selectOption('2');
  await actual.getByRole('button',{name:'+ 디지몬 추가',exact:true}).click();
  await actual.getByLabel('디지몬 후보 2',{exact:true}).fill('황제드라몬:팔라딘모드');
  await actual.getByLabel('디지몬 후보 2',{exact:true}).press('Tab');
  await actual.getByLabel('육성 단계 2',{exact:true}).selectOption('t6');
  await actual.getByLabel('후보 2 고정',{exact:true}).check();
  await actual.getByRole('button',{name:'+ 디지몬 추가',exact:true}).click();
  await actual.getByLabel('디지몬 후보 3',{exact:true}).fill('황제드라몬:팔라딘모드');
  await actual.getByLabel('디지몬 후보 3',{exact:true}).press('Tab');
  await actual.getByLabel('후보 3 고정',{exact:true}).check();
  const recommendationPanel=actual.locator('section').filter({has:actual.getByRole('heading',{name:'추천 편성',exact:true})});
  await recommendationPanel.getByLabel('제외 디지몬 1',{exact:true}).fill('샤인그레이몬:루인모드');
  await recommendationPanel.getByRole('button',{name:'+ 제외 디지몬 추가',exact:true}).click();
  await recommendationPanel.getByLabel('제외 디지몬 2',{exact:true}).fill('샤인그레이몬:버스트모드');
  await recommendationPanel.getByLabel('빈자리에 넣을 디지몬의 육성 단계',{exact:true}).selectOption('s1');
  await actual.getByRole('button',{name:'빈자리 추천'}).click();
  const firstRecommended=actual.locator('details[open]').filter({hasText:/1위 · 120초 공격 지표/});
  await firstRecommended.getByText(/황제드라몬:팔라딘모드 · 딜러 · 6초월 완료.*고정/).waitFor();
  assert.equal(await firstRecommended.locator('li').count(),5);
  assert.equal(await firstRecommended.locator('li').filter({hasText:/영원 20레벨 1성 · 추천$/}).count(),3);
  assert.equal(await firstRecommended.locator('li').filter({hasText:/황제드라몬:팔라딘모드.*고정/}).count(),2);
  assert.equal(await firstRecommended.getByText(/샤인그레이몬:(루인모드|버스트모드)/).count(),0);
  const nextTarget=actual.getByLabel('다음에 키울 디지몬',{exact:true});
  const targetOptions=await nextTarget.locator('option').allTextContents();
  assert.ok(targetOptions.length>5);
  await nextTarget.selectOption({index:targetOptions.length-1});
  await actual.locator('summary').getByText(/^육성 후보 포함 최고 덱/).waitFor();
  const recommendationResult=actual.locator('section').filter({has:actual.getByRole('heading',{name:'추천 결과',exact:true})});
  assert.equal(await recommendationResult.locator('details[open] li').count(),5);
  await actual.close();
  assert.deepEqual(errors,[]);
  console.log('Chromium · mobile + desktop, inventory, A/B, toggles, backup, admin, offline, cache refresh');
} finally {
  await browser?.close();
  server.close();
}
