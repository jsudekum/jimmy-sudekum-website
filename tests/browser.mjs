import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import {createPortfolio} from '../server.mjs';

const clients={chromium,firefox,webkit};
const tinyMp4=Buffer.from(
  'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAOxbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAtt0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAIAAABAAAAAAJTbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAKABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAB/m1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAb5zdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2My4yNC4xMDAgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAFA8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABn4AAAAAAAAABhzdHRzAAAAAAAAAAEAAAAKAAAEAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAYGN0dHMAAAAAAAAACgAAAAEAAAgAAAAAAQAAFAAAAAABAAAIAAAAAAEAAAAAAAAAAQAABAAAAAABAAAUAAAAAAEAAAgAAAAAAQAAAAAAAAABAAAEAAAAAAEAAAgAAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAAKAAAAAQAAADxzdHN6AAAAAAAAAAAAAAAKAAACxQAAAAwAAAAMAAAADAAAAAwAAAASAAAADgAAAAwAAAAMAAAAEgAAABRzdGNvAAAAAAAAAAEAAAPhAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2My4xNi4xMDAAAAAIZnJlZQAAA0dtZGF0AAACrgYF//+q3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTEwIHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAD2WIhAAR//73iB8yy2+ceQAAAAhBmiRsQQ/+4AAAAAhBnkJ4h3+3gQAAAAgBnmF0Q3+6gAAAAAgBnmNqQ3+6gQAAAA5BmmhJqEFomUwId//+4QAAAApBnoZFESw7/7eBAAAACAGepXRDf7qBAAAACAGep2pDf7qAAAAADkGaqUmoQWyZTAhv//7g','base64');

async function checkLinks(page,url) {
  const {content,version}=await (await page.request.get(url+'/api/manage')).json();
  const project=(n,title,place='home')=>({
    ...content.projects[0],loop:'',slug:'',title,place,id:'12345678-1234-4321-8234-'+String(n).padStart(12,'0')
  });
  const home=project(1,'Café & Co.'), grid=project(2,'Café & Co.','grid');
  // Deliberately put the higher ID first. Reordering must not swap duplicate links.
  content.projects.push(grid,home,project(3,'YoungLA'),project(4,'Bio'),project(5,'東京'),project(6,'!!!'));
  const save=await page.request.put(url+'/api/manage',{
    headers:{origin:url,'X-Portfolio':'editor'},data:{version,content}
  });
  assert.equal(save.status(),200);
  await page.goto(url+'/#'+home.id);
  await page.waitForURL(url+'/#cafe-co');
  const selected=page.locator('.feature:not([inert])');
  assert.equal(await selected.getAttribute('data-id'),home.id);
  await page.reload();
  assert.equal(await selected.getAttribute('data-id'),home.id);
  await page.goto(url+'/#film/'+home.id);
  await page.waitForURL(url+'/#film/cafe-co');
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForURL(url+'/#cafe-co');
  await page.locator('dialog[open]').waitFor({state:'detached'});
  for (const slug of ['youngla-2','bio-2','project','project-2','bio']) {
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(s=>decodeURIComponent(location.hash)==='#'+s,slug);
  }
  await page.goto(url+'/more-work#film/'+grid.id);
  await page.waitForURL(url+'/more-work#film/cafe-co-2');
  await page.locator('dialog[open]').waitFor();
  await page.goBack();
  await page.waitForURL(url+'/more-work');
  await page.locator('dialog[open]').waitFor({state:'detached'});
  await page.locator('[data-id="'+grid.id+'"]').click();
  await page.waitForURL(url+'/more-work#film/cafe-co-2');
}

async function check(name) {
  const dir=mkdtempSync(join(tmpdir(),'portfolio-browser-'));
  const server=createPortfolio({dataDir:dir,local:true});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  const url='http://127.0.0.1:'+(typeof address==='object' && address ? address.port : 0);
  const options=name==='chromium' && !existsSync(chromium.executablePath()) ? {channel:'chrome'} : {};
  const browser=await clients[name].launch(options);
  const errors=[];
  function observe(page) {
    page.route('**/*.mp4*',route=>route.fulfill({contentType:'video/mp4',body:tinyMp4}));
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
  }
  try {
    const p=await browser.newPage({viewport:{width:1280,height:720}});
    observe(p);
    const waitSlide=id=>p.waitForFunction(id=>document.querySelector('.panel:not([inert])')?.matches(id) && !document.querySelector('.moving'),id);
    const exit=()=>p.locator('dialog[open]').waitFor({state:'detached'});
    // Playwright WebKit adds scrolling-state/rAF round-trips to every
    // mouse.wheel call, so a momentum tail can arrive with >160ms gaps and
    // look like new gestures. Dispatch the same pixel deltas in-page for
    // WebKit; Chromium/Firefox keep real mouse.wheel coverage.
    const wheel=async delta=>{
      if (name!=='webkit') return p.mouse.wheel(0,delta);
      await p.evaluate(deltaY=>{
        const target=document.elementFromPoint(innerWidth/2,innerHeight/2) || window;
        target.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY,deltaMode:0,clientX:innerWidth/2,clientY:innerHeight/2}));
      },delta);
    };
    const momentumTail=async deltas=>{
      if (name!=='webkit') { for (const delta of deltas) await wheel(delta); return; }
      await p.evaluate(async values=>{
        const target=document.elementFromPoint(innerWidth/2,innerHeight/2) || window;
        for (const deltaY of values) {
          target.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY,deltaMode:0,clientX:innerWidth/2,clientY:innerHeight/2}));
          await new Promise(done=>setTimeout(done,20));
        }
      },deltas);
    };
    await p.goto(url);
    await p.mouse.move(640,360);
    await wheel(110);
    await p.waitForTimeout(140);
    await momentumTail([88,64,55,32,18,11,8]);
    await waitSlide('[data-id="inside-ff7-rebirth"]');
    await p.waitForFunction(()=>/** @type {HTMLVideoElement|null} */(document.querySelector('.feature video'))?.currentTime>0);
    await p.keyboard.press('ArrowUp');
    await waitSlide('#title');
    // A reverse tick before the first animation finishes must not disappear.
    await wheel(100);
    await p.waitForSelector('.moving');
    await wheel(-100);
    await waitSlide('#title');
    // Repeated ticks never give the old debounce its required 160ms gap.
    await p.keyboard.press('ArrowDown');
    await waitSlide('[data-id="inside-ff7-rebirth"]');
    await p.keyboard.press('ArrowDown');
    await waitSlide('[data-id="youngla"]');
    for (let tick=0;tick<16;tick++) {
      await wheel(-100);
      await p.waitForTimeout(75);
    }
    await waitSlide('#title');
    assert.equal(new URL(p.url()).hash,'');
    console.log(name,'wheel momentum, mid-slide reversal, sustained upward ticks, preview playback and return to title passed');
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
    await mobile.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(undefined)))));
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
          const e=/** @type {Event & {changedTouches:{clientY:number,clientX:number}[],touches:{clientY:number,clientX:number}[]}} */ (new Event(name,{bubbles:true,cancelable:true}));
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
    await p.setInputFiles('[data-upload=poster]','public/apple-touch-icon.png');
    await p.waitForFunction(()=>/** @type {HTMLInputElement|null} */(document.querySelector('#poster'))?.value.startsWith('/uploads/'));
    // The current editor uploads covers and takes a link for the film.
    await p.fill('#film','https://example.com/sample.mp4');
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
    assert.equal(new URL(live.url()).hash,'#sample-reel');
    await live.click('.feature:not([inert])');
    assert.equal(new URL(live.url()).hash,'#film/sample-reel');
    await live.click('.play');
    await live.waitForFunction(()=>/** @type {HTMLVideoElement|null} */(document.querySelector('.screen video'))?.currentTime>.05);
    await live.keyboard.press('Escape');
    await live.locator('dialog[open]').waitFor({state:'detached'});
    assert.equal(await live.locator('.screen video').count(),0);
    assert.equal(new URL(live.url()).hash,'#sample-reel');
    await live.close();
    await p.click('#restore');
    await p.getByText('Version restored',{exact:true}).waitFor();
    assert.equal(await p.locator('.name').count(),6);
    await p.locator('.name').first().click();
    await p.click('#remove');
    assert.equal(await p.locator('.name').count(),5);
    await p.click('#discard');
    assert.equal(await p.locator('.name').count(),6);
    const links=await browser.newPage({reducedMotion:'reduce'});
    observe(links);
    await checkLinks(links,url);
    await links.close();
    assert.deepEqual(errors,[]);
    console.log(name,'editor, upload, order, preview, publish, playback, restore, removal, named links, old bookmarks and duplicate titles passed');
  } finally {
    await browser.close();
    server.close();
    rmSync(dir,{recursive:true});
  }
}
const names=process.argv.length>2?process.argv.slice(2):Object.keys(clients);
for (const name of names) await check(name);
