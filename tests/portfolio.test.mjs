import { enrichContent } from '../public/seo.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createPortfolio} from '../server.mjs';
import {source,validate} from '../public/media.mjs';
import {fetchVideoMetadata,metadataFromHTML,metadataFromOEmbed} from '../metadata.mjs';

const example=JSON.parse(readFileSync(new URL('../portfolio.json',import.meta.url)));
async function setup(t,config={}) {
  const dataDir=mkdtempSync(join(tmpdir(),'portfolio-'));
  let app;
  const run=async()=>{
    app=createPortfolio({dataDir,...config});
    app.listen(0,'127.0.0.1');
    await once(app,'listening');
    return 'http://127.0.0.1:'+app.address().port;
  };
  const url=await run();
  t.after(()=>{app.close();rmSync(dataDir,{recursive:true});});
  function request(path,method='GET',body,headers={}) {
    return fetch(url+path,{method,headers:{origin:url,'x-portfolio':'editor','content-type':'application/json',...headers},
      body:Buffer.isBuffer(body)?body:JSON.stringify(body)});
  }
  return {url,request,dataDir, restart:async()=>{app.close();return run();}};
}

test('normalizes embed providers and rejects malformed fields',()=>{
  assert.equal(validate(example),'');
  for (const address of ['https://youtu.be/_aHRNjccJE8','https://www.youtube.com/watch?v=_aHRNjccJE8','https://youtube.com/embed/_aHRNjccJE8'])
    assert.match(source(address).url,/youtube-nocookie.com\/embed\/_aHRNjccJE8/);
  assert.match(source('https://vimeo.com/123456789/abcxyz').url,/h=abcxyz/);
  assert.match(source('https://player.vimeo.com/video/123456789?h=xyz').url,/h=xyz/);
  for (const value of ['javascript:alert(1)','data:video/mp4,a','https://youtu.be/x','/uploads/../../server.mjs','https://bad.example.com/','https://vimeo.com/channels']) assert.equal(source(value),null);
  assert.ok(validate({...example,projects:[example.projects[0],example.projects[0]]}));
  assert.ok(validate({...example,email:'not an email'}));
});
test('locked unless explicitly run locally or signed in',async t=>{
  const {request}=await setup(t);
  assert.equal((await request('/api/manage')).status,403);
  assert.equal((await request('/')).status,200);
  assert.equal((await request('/portfolio.json')).status,404);
});
test('authenticated session, same-origin writes and logout',async t=>{
  const {request,restart}=await setup(t,{password:'test-only'});
  assert.equal((await request('/api/manage')).status,401);
  assert.equal((await request('/api/login','POST',{password:'invalid'})).status,401);
  const ok=await request('/api/login','POST',{password:'test-only'});
  assert.equal(ok.status,200);
  const cookie=ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/api/manage','GET',undefined,{cookie})).status,200);
  assert.equal((await request('/api/manage','PUT',{},{cookie,origin:'https://elsewhere.example'})).status,403);
  const restarted=await restart();
  assert.equal((await fetch(restarted+'/api/manage',{headers:{cookie}})).status,200);
  assert.equal((await fetch(restarted+'/api/logout',{method:'POST',headers:{origin:restarted,'x-portfolio':'editor','content-type':'application/json',cookie},body:'{}'})).status,200);
  assert.equal((await fetch(restarted+'/api/manage',{headers:{cookie}})).status,401);
});
test('publish, conflict check, private draft filtering, restart and recovery',async t=>{
  const {request,restart}=await setup(t,{local:true});
  const initial=await (await request('/api/manage')).json();
  const content=structuredClone(initial.content);
  content.projects[0].title='Invisible entry';
  content.projects[0].place='hidden';
  content.bio='</script><script>alert("hi")</script>';
  assert.equal((await request('/api/manage','PUT',{version:0,content})).status,200);
  assert.equal((await request('/api/manage','PUT',initial)).status,409);
  const html=await (await request('/')).text();
  assert.ok(content.email && !html.includes(content.email));
  assert.equal(atob(/"emailCode":"([^"]*)"/.exec(html)[1]),content.email);
  assert.ok(!html.includes('Invisible entry') && !html.includes('<script>alert('));
  assert.equal((await request('/api/manage','PUT',{version:1,content:{}})).status,400);
  const url=await restart();
  const result=await (await fetch(url+'/api/manage')).json();
  assert.deepEqual(result.content,content);
  const restored=await (await fetch(url+'/api/manage',{method:'PUT',headers:{origin:url,'x-portfolio':'editor','content-type':'application/json'},
    body:JSON.stringify({restore:true,version:1})})).json();
  assert.deepEqual(restored.content,initial.content);
});

test('versioned assets cache long-term and security headers are present',async t=>{
  const {url,request}=await setup(t);
  const html=await (await request('/')).text();
  assert.match(html,/href="\/favicon\.ico\?v=[a-f0-9]+"/);
  assert.match(html,/href="\/apple-touch-icon\.png\?v=[a-f0-9]+"/);
  const cssPath=/href="(\/site\.css\?v=[a-f0-9]+)"/.exec(html)[1];
  const jsPath=/src="(\/site\.mjs\?v=[a-f0-9]+)"/.exec(html)[1];
  const css=await request(cssPath);
  assert.equal(css.headers.get('cache-control'),'public,max-age=31536000,immutable');
  const cssText=await css.text();
  assert.doesNotMatch(cssText,/film-grain|contrast\(|saturate\(|data:image/);
  assert.match(cssText,/bricolage-grotesque\.woff2\?v=[a-f0-9]+/);
  const js=await (await request(jsPath)).text();
  assert.match(js,/viewer\.mjs\?v=[a-f0-9]+/);
  const plain=await request('/site.css');
  assert.equal(plain.headers.get('cache-control'),'no-cache');
  assert.equal((await request('/site.css','GET',undefined,{'if-none-match':plain.headers.get('etag')})).status,304);
  assert.equal((await request('/favicon.ico')).headers.get('content-type'),'image/x-icon');
  assert.equal((await request('/apple-touch-icon.png')).headers.get('content-type'),'image/png');
  const secure=await fetch(url+'/',{headers:{'x-forwarded-proto':'https'}});
  assert.equal(secure.headers.get('strict-transport-security'),'max-age=31536000');
});

test('uploads and video byte ranges',async t=>{
  const {request}=await setup(t,{local:true});
  const poster=readFileSync(new URL('../public/apple-touch-icon.png',import.meta.url));
  const clip=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(256)]);
  const {url}=await (await request('/api/upload','POST',poster)).json();
  assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),poster);
  const film=await (await request('/api/upload','POST',clip)).json();
  const bytes=await request(film.url,'GET',undefined,{range:'bytes=50-199'});
  assert.equal(bytes.status,206);
  assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),clip.subarray(50,200));
  assert.equal((await request(film.url,'GET',undefined,{range:'bytes=999999999-'})).status,416);
  assert.equal((await request('/api/upload','POST',Buffer.from('<script>test</script>'))).status,415);
});
test('traffic counts people, skips bots and the owner, and stores no addresses',async t=>{
  const lookup=()=>({city:'Los Angeles',region:'California',country:'US',org:'Example Studio'});
  const {url,request}=await setup(t,{password:'test-only',lookup});
  const visit=(path,headers={})=>fetch(url+path,{headers:{'user-agent':'Mozilla/5.0 (Macintosh) Safari/605','x-real-ip':'203.0.113.7',...headers}});
  await visit('/?ref=netflix');
  await visit('/more-work',{referer:'https://www.linkedin.com/feed'});
  await visit('/',{'user-agent':'Googlebot/2.1'});
  await visit('/?preview');
  const login=await request('/api/login','POST',{password:'test-only'});
  const cookies=login.headers.getSetCookie().map(c=>c.split(';')[0]);
  await visit('/',{cookie:cookies[1]});
  assert.equal((await request('/api/traffic')).status,401);
  const report=await (await request('/api/traffic','GET',undefined,{cookie:cookies[0]})).json();
  assert.equal(report.views,2);
  assert.equal(report.visitors,1);
  assert.deepEqual(report.places,[{name:'Los Angeles, California, United States',count:1}]);
  assert.deepEqual(report.sources.map(s=>s.name).sort(),['linkedin.com','netflix']);
  assert.ok(!JSON.stringify(report).includes('203.0.113.7'));
});

test('SEO project pages, sitemap, metadata and old-page redirects',async t=>{
  const {url,request}=await setup(t);
  const home=await (await request('/')).text();
  assert.match(home,/Video Editor for Brands, Commercials &#38; Games/);
  assert.match(home,/href="\/work\/inside-final-fantasy-vii-rebirth"/);
  assert.match(home,/ProfilePage/);
  assert.equal((home.match(/<main\b/g)||[]).length,1);
  assert.equal((home.match(/<h1\b/g)||[]).length,1);
  assert.match(home,/<h1 class="mark">/);
  const more=await (await request('/more-work')).text();
  assert.equal((more.match(/<main\b/g)||[]).length,1);
  assert.equal((more.match(/<h1\b/g)||[]).length,1);
  assert.match(more,/<h2 id="archive-title">More Work<\/h2>/);
  const project=await (await request('/work/inside-final-fantasy-vii-rebirth')).text();
  assert.match(project,/Inside FF7 Rebirth \| Edited by Jimmy Sudekum/);
  assert.match(project,/VideoObject/);
  assert.match(project,/documentary episodes for Square Enix/);
  const sitemap=await (await request('/sitemap.xml')).text();
  assert.match(sitemap,/https:\/\/jimmysudekum\.com\/work\/youngla/);
  const redirect=await fetch(url+'/riot-games',{redirect:'manual'});
  assert.equal(redirect.status,301);
  assert.equal(redirect.headers.get('location'),'/more-work');
});

test('health endpoint and data-directory backup restore',async t=>{
  const {request,dataDir}=await setup(t,{local:true});
  const health=await request('/healthz');
  assert.equal(health.status,200);
  assert.equal((await health.json()).ok,true);
  const initial=await (await request('/api/manage')).json();
  const content=structuredClone(initial.content);
  content.headline='Backup restore check';
  assert.equal((await request('/api/manage','PUT',{version:initial.version,content})).status,200);
  const backup=mkdtempSync(join(tmpdir(),'portfolio-backup-'));
  t.after(()=>rmSync(backup,{recursive:true}));
  cpSync(dataDir,backup,{recursive:true});
  const restored=createPortfolio({dataDir:backup,local:true});
  restored.listen(0,'127.0.0.1');
  await once(restored,'listening');
  t.after(()=>restored.close());
  const page=await (await fetch('http://127.0.0.1:'+restored.address().port+'/')).text();
  assert.match(page,/Backup restore check/);
});


test('enrichContent preserves restored headline and bio copy', () => {
  const headline='My favorite thing about my work is collaborating with others.';
  const bio='From producing to composing to sound mixing, I’ve done virtually every crew role.';
  const content=enrichContent({headline,bio,projects:[]});
  assert.equal(content.headline,headline);
  assert.equal(content.bio,bio);
});


test('video metadata fills title, credits, description, cover and search fields', async () => {
  const vimeo=metadataFromOEmbed({
    title:'Brand Film',description:'Agency: Example Agency\nDirector: Jane Doe\nA short film.',
    thumbnail_url:'https://example.com/cover.jpg',author_name:'Example Studio',
    upload_date:'2026-02-03 04:05:06',duration:47
  },'https://vimeo.com/123');
  assert.equal(vimeo.title,'Brand Film');
  assert.equal(vimeo.agency,'Example Agency');
  assert.equal(vimeo.director,'Jane Doe');
  assert.equal(vimeo.poster,'https://example.com/cover.jpg');
  assert.equal(vimeo.year,2026);
  assert.equal(vimeo.duration,47);

  const generic=metadataFromHTML(`<meta property="og:title" content="Generic &amp; Film">
    <meta property="og:description" content="Client: Acme. A generic description.">
    <meta property="og:image" content="https://example.com/generic.jpg">
    <script type="application/ld+json">{"@type":"VideoObject","uploadDate":"2025-01-02","duration":"PT1M30S"}</script>`,
    'https://example.com/watch');
  assert.equal(generic.title,'Generic & Film');
  assert.equal(generic.client,'Acme');
  assert.equal(generic.duration,90);

  await assert.rejects(fetchVideoMetadata('https://127.0.0.1/video'),/cannot be read/);
  await assert.rejects(fetchVideoMetadata('https://localhost/video'),/cannot be read/);
});

test('authenticated backup download and restore import',async t=>{
  const {url,request,dataDir}=await setup(t,{password:'test-only'});
  assert.equal((await request('/api/backup')).status,401);
  const login=await request('/api/login','POST',{password:'test-only'});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const poster=readFileSync(new URL('../public/apple-touch-icon.png',import.meta.url));
  const upload=await (await request('/api/upload','POST',poster,{cookie})).json();
  const initial=await (await request('/api/manage','GET',undefined,{cookie})).json();
  const content=structuredClone(initial.content);
  content.headline='Backed up headline';
  content.projects[0].poster=upload.url;
  assert.equal((await request('/api/manage','PUT',{version:initial.version,content},{cookie})).status,200);

  const backupResponse=await request('/api/backup','GET',undefined,{cookie});
  assert.equal(backupResponse.status,200);
  assert.match(backupResponse.headers.get('content-disposition'),/jimmy-sudekum-site-backup-.*\.zip/);
  const backup=Buffer.from(await backupResponse.arrayBuffer());
  assert.equal(backup.subarray(0,2).toString(),'PK');
  assert.ok(backup.includes(Buffer.from('manifest.json')));
  assert.ok(backup.includes(Buffer.from('content.json')));
  assert.ok(backup.includes(Buffer.from(upload.url.slice(1))));
  assert.ok(!backup.includes(Buffer.from('sessions.json')));
  assert.ok(!backup.includes(Buffer.from('traffic.jsonl')));
  assert.ok(!backup.includes(Buffer.from('traffic.key')));

  // Change live content and remove the uploaded file, then restore both.
  const changed=structuredClone(content);
  changed.headline='Changed after backup';
  changed.projects[0].poster=initial.content.projects[0].poster;
  const current=await (await request('/api/manage','GET',undefined,{cookie})).json();
  assert.equal((await request('/api/manage','PUT',{version:current.version,content:changed},{cookie})).status,200);
  rmSync(join(dataDir,upload.url));
  const latest=await (await request('/api/manage','GET',undefined,{cookie})).json();
  const restore=await fetch(url+'/api/restore?version='+latest.version,{
    method:'POST',headers:{origin:url,'x-portfolio':'editor','content-type':'application/zip',cookie},body:backup
  });
  assert.equal(restore.status,200);
  const restored=await restore.json();
  assert.equal(restored.content.headline,'Backed up headline');
  assert.equal(restored.canRestore,true);
  assert.deepEqual(Buffer.from(await (await request(upload.url)).arrayBuffer()),poster);

  // Version conflicts and corrupt files do not publish.
  const conflict=await fetch(url+'/api/restore?version=0',{
    method:'POST',headers:{origin:url,'x-portfolio':'editor','content-type':'application/zip',cookie},body:backup
  });
  assert.equal(conflict.status,409);
  const corrupt=Buffer.from(backup);
  corrupt[corrupt.length-30]^=0xff;
  const bad=await fetch(url+'/api/restore?version='+restored.version,{
    method:'POST',headers:{origin:url,'x-portfolio':'editor','content-type':'application/zip',cookie},body:corrupt
  });
  assert.ok([400,409].includes(bad.status));
  const after=await (await request('/api/manage','GET',undefined,{cookie})).json();
  assert.equal(after.content.headline,'Backed up headline');
});
