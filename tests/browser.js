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
let updated=false;
const server=createServer(async (req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const app=pathname.startsWith('/raid/');
  const local=app?pathname.slice(6)||'index.html':pathname.slice(1);
  const root=resolve(app?'dist':'.');
  const file=resolve(root,local);
  try {
    assert.ok(file.startsWith(root+'/'));
    let bytes=await readFile(file);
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
  await page.getByRole('link',{name:'보관함 열기'}).click();
  for (const [alias,atk] of [['첫 개체','100'],['둘째 개체','250']]) {
    await page.getByRole('button',{name:'디지몬 등록'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('종류').fill('아구몬');
    await dialog.getByLabel('개체 별칭').fill(alias);
    await dialog.getByLabel('공격력',{exact:true}).fill(atk);
    await dialog.getByRole('button',{name:'저장',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  }
  await page.getByRole('link',{name:'계정 설정',exact:true}).click();
  await page.getByLabel('디지몬 보유 데미지 증가 (%)').fill('2000000');
  await page.getByLabel('장비 보유 데미지 증가 (%)').fill('200');
  await page.getByRole('button',{name:'계정 설정 저장'}).click();
  await page.getByRole('link',{name:'레이드 계산',exact:true}).click();
  const slot=page.getByLabel('덱 A 슬롯 1',{exact:true});
  await slot.waitFor();
  const values=await slot.locator('option').evaluateAll(items=>items.slice(1).map(item=>item.value));
  assert.equal(values.length,2);
  await slot.selectOption(values[0]);
  assert.equal(await page.getByLabel('덱 A 슬롯 2',{exact:true}).locator('option').count(),2);
  await page.getByLabel('덱 B 슬롯 1',{exact:true}).selectOption(values[1]);
  const attackCells=page.getByLabel('덱 A 조건별 예상 공격력').locator('tbody td');
  await attackCells.first().waitFor();
  const attack=await attackCells.allTextContents();
  assert.equal(attack.length,4);
  assert.ok(new Set(attack).size===4);
  await page.getByLabel('디지몬 보유효과 적용').uncheck();
  assert.match(await page.locator('.metric.selected').innerText(),/디지몬 보유효과 제외/);
  await page.getByLabel('장비 보유효과 적용').uncheck();
  assert.match(await page.locator('.metric.selected').innerText(),/두 보유효과 제외/);
  const numbers=await page.locator('.result-grid').innerText();
  await page.reload();
  await page.getByRole('heading',{name:'레이드 덱 계산기'}).waitFor();
  assert.equal(await page.locator('.result-grid').innerText(),numbers);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'세트효과',exact:true}).click();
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
  assert.equal(await page.locator('.result-grid').innerText(),numbers);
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
  assert.equal(await page.locator('.result-grid').innerText(),numbers);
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
  assert.deepEqual(errors,[]);
  console.log('Chromium · mobile + desktop, inventory, A/B, toggles, backup, admin, offline, cache refresh');
} finally {
  await browser?.close();
  server.close();
}
