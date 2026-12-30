import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import {createPortfolio} from '../server.mjs';

const clients={chromium,firefox,webkit};
async function check(name) {
  const dir=mkdtempSync(join(tmpdir(),'portfolio-browser-'));
  const server=createPortfolio({dataDir:dir,local:true});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const options=name==='chromium' && !existsSync(chromium.executablePath()) ? {channel:'chrome'} : {};
  const browser=await clients[name].launch(options);
  const errors=[];
  function observe(page) {
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
  }
  try {
    const p=await browser.newPage({viewport:{width:1280,height:720}});
    observe(p);
    const waitSlide=id=>p.waitForFunction(id=>document.querySelector('.panel:not([inert])')?.matches(id) && !document.querySelector('.moving'),id);
    const exit=()=>p.locator('dialog[open]').waitFor({state:'detached'});
    await p.goto(url);
    await p.mouse.wheel(0,110);
    await p.waitForTimeout(140);
    for (const delta of [88,64,55,32,18,11,8]) await p.mouse.wheel(0,delta);
    await waitSlide('[data-id="inside-ff7-rebirth"]');
    await p.waitForFunction(()=>document.querySelector('.feature video').currentTime>0);
    await p.keyboard.press('ArrowUp');
    await waitSlide('#title');
    console.log(name,'motion, wheel momentum, preview playback and return to title passed');
    await p.emulateMedia({reducedMotion:'reduce'});
    for (const [width,height] of [[320,568],[375,667],[390,844],[430,932],[768,1024],[844,390],[864,884],[1444,812],[1920,1080],[2560,900]]) {
      await p.setViewportSize({width,height});
      const fits=await p.evaluate(()=>{
        const rect=document.querySelector('.last').getBoundingClientRect();
        const first=document.querySelector('.first').getBoundingClientRect();
        const end=document.querySelector('.role').getBoundingClientRect();
        return [rect,first,end].every(r=>r.left>=0 && r.top>=0 && r.right<=innerWidth+.5 && r.bottom<=innerHeight+.5 && r.width>0)
          && document.documentElement.scrollWidth<=innerWidth;
      });
      assert.ok(fits,'title fits '+width+'x'+height);
    }
    await p.setViewportSize({width:390,height:844});
    await p.keyboard.press('ArrowRight');
    await waitSlide('.feature');
    await p.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:'Video host'}));
    await p.locator('.feature:not([inert])').click();
    await p.locator('.play').click();
    await p.locator('.screen iframe').waitFor();
    assert.match(await p.locator('.screen iframe').getAttribute('src'),/^https:\/\/www.youtube-nocookie.com\/embed\/_aHRNjccJE8/);
    await p.goBack();
    await exit();
    await p.keyboard.press('ArrowLeft');
    await waitSlide('#title');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    await waitSlide('[data-id="youngla"]');
    await p.locator('[data-id="youngla"]').click();
    assert.deepEqual(await p.locator('dt').allTextContents(),['Project:','Agency:','Director:']);
    assert.deepEqual(await p.locator('dd').allTextContents(),['YoungLA','WolfPak Films','Jimmy Derner']);
    assert.equal(await p.locator('dialog a').count(),0);
    assert.ok(await p.locator('dl').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await p.keyboard.press('Escape');
    await exit();
    await p.locator('[data-id="youngla"]').click();
    await p.goBack();
    await exit();
    await p.goForward();
    await p.locator('dialog[open]').waitFor();
    await p.mouse.click(12,40);
    await exit();
    await waitSlide('[data-id="youngla"]');
    await p.keyboard.press('ArrowDown');
    await p.locator('.more').click();
    await p.locator('[data-id="amazon"]').click();
    assert.deepEqual(await p.locator('dd').allTextContents(),['Amazon — Why I’m Here','Lacey Uhlemeyer']);
    await p.goBack();
    await exit();
    assert.equal(new URL(p.url()).pathname,'/more-work');
    await p.locator('.back').click();
    await waitSlide('#bio');
    assert.equal(await p.locator('.email').getAttribute('href'),'mailto:jimmysudekum@gmail.com');
    console.log(name,'10 viewport sizes, credit fields, grid, Back, Forward, Escape and outside tap passed');

    const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:name!=='firefox',reducedMotion:'reduce'});
    observe(mobile);
    await mobile.goto(url);
    await mobile.locator('.cover-button').waitFor();
    await mobile.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    // Use real Chrome touch input when available and DOM touch events on other engines.
    const cdp=name==='chromium'?await mobile.context().newCDPSession(mobile):null;
    async function swipe(down=false) {
      const start=down?160:580, stop=down?580:160;
      if (cdp) {
        for (const [type,y] of [['touchStart',start],['touchMove',(start+stop)/2],['touchMove',stop],['touchEnd',stop]])
          await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:120,y}]});
      } else await mobile.evaluate(([from,to])=>{
        const target=document.elementFromPoint(120,from);
        for (const [name,y] of [['touchstart',from],['touchmove',to],['touchend',to]]) {
          const e=new Event(name,{bubbles:true,cancelable:true});
          e.changedTouches=[{clientY:y,clientX:120}];
          e.touches=name==='touchend'?[]:e.changedTouches;
          target.dispatchEvent(e);
        }
      },[start,stop]);
      await mobile.waitForTimeout(130);
    }
    await swipe();
    assert.equal(await mobile.locator('.panel:not([inert])').getAttribute('data-id'),'inside-ff7-rebirth');
    await swipe(true);
    assert.equal(await mobile.locator('.panel:not([inert])').getAttribute('id'),'title');
    await mobile.tap('.cover-button');
    await mobile.tap('[data-id="inside-ff7-rebirth"]');
    await mobile.locator('dialog[open]').waitFor();
    await swipe(true);
    await mobile.locator('dialog[open]').waitFor({state:'detached'});
    await mobile.close();
    console.log(name,'touch navigation, tap and swipe dismissal passed');

    p.on('dialog',d=>d.accept());
    await p.goto(url+'/admin');
    await p.locator('#add').click();
    await p.fill('[name=title]','Sample reel');
    await p.fill('[name=director]','Sample credit');
    await p.setInputFiles('[data-upload=poster]','public/media/youngla.jpg');
    await p.waitForFunction(()=>document.querySelector('#poster').value.startsWith('/uploads/'));
    await p.setInputFiles('[data-upload=film]','public/media/inside-ff7.mp4');
    await p.waitForFunction(()=>document.querySelector('#film').value.startsWith('/uploads/'));
    await p.locator('#save').click();
    await p.getByRole('button',{name:'Move Sample reel up'}).click();
    await p.getByRole('button',{name:'Move Sample reel up'}).click();
    await p.getByRole('combobox',{name:'Show YoungLA in'}).selectOption('grid');
    await p.getByRole('combobox',{name:'Show Airtable — Baker Hughes in'}).selectOption('hidden');
    await p.fill('#email','test@example.org');
    await p.click('#preview');
    const preview=p.frameLocator('#review iframe');
    await preview.getByRole('button',{name:'View selected work'}).click();
    await preview.getByRole('button',{name:'Watch Sample reel'}).waitFor();
    assert.equal((await (await p.request.get(url+'/api/manage')).json()).version,0);
    await p.locator('#endPreview').click();
    await p.locator('#publish').click();
    await p.getByText('Changes published',{exact:true}).waitFor();
    await p.reload();
    assert.equal(await p.locator('.name').first().textContent(),'Sample reel');
    const live=await browser.newPage({reducedMotion:'reduce'});
    observe(live);
    await live.goto(url);
    assert.equal(await live.locator('[data-id="airtable"]').count(),0);
    assert.equal(await live.locator('#archive [data-id="youngla"]').count(),1);
    assert.equal(await live.locator('.email').getAttribute('href'),'mailto:test@example.org');
    await live.click('.cover-button');
    await live.click('.feature:not([inert])');
    await live.click('.play');
    await live.waitForFunction(()=>document.querySelector('.screen video')?.currentTime>.05);
    await live.keyboard.press('Escape');
    await live.locator('dialog[open]').waitFor({state:'detached'});
    assert.equal(await live.locator('.screen video').count(),0);
    await live.close();
    await p.click('#restore');
    await p.getByText('Version restored',{exact:true}).waitFor();
    assert.equal(await p.locator('.name').count(),6);
    await p.locator('.name').first().click();
    await p.click('#remove');
    assert.equal(await p.locator('.name').count(),5);
    await p.click('#discard');
    assert.equal(await p.locator('.name').count(),6);
    assert.deepEqual(errors,[]);
    console.log(name,'uploads, order, placements, preview isolation, publish, local film playback, restore and removal passed');
  } finally {
    await browser.close();
    server.close();
    rmSync(dir,{recursive:true});
  }
}
const names=process.argv.length>2?process.argv.slice(2):Object.keys(clients);
for (const name of names) await check(name);
