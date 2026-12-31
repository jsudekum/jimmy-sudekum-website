import {designCSS} from './public/design.mjs';
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, createReadStream, createWriteStream, statSync, unlinkSync } from 'node:fs';
import { once } from 'node:events';
import { join, resolve, dirname, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './public/media.mjs';
import { createTraffic } from './traffic.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const load = file => readFileSync(join(root,file),'utf8');
let template = load('index.html');
const types = {
  css:'text/css', mjs:'text/javascript', svg:'image/svg+xml', html:'text/html',
  jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', png:'image/png', avif:'image/avif',
  mp4:'video/mp4', webm:'video/webm', woff2:'font/woff2', txt:'text/plain', ico:'image/x-icon'
};

const publicRoot=join(root,'public');
const assetVersions=new Map();
const assetTexts=new Map();
const compressedAssets=new Map();
function publicPath(pathname) {
  const path=resolve(publicRoot,'.'+pathname);
  return path.startsWith(publicRoot+'/') && statSync(path,{throwIfNoEntry:false})?.isFile() ? path : null;
}
function assetText(pathname,seen=new Set()) {
  if (!seen.size && assetTexts.has(pathname)) return assetTexts.get(pathname);
  const path=publicPath(pathname);
  const text=readFileSync(path,'utf8');
  if (pathname.startsWith('/vendor/')) {
    if (!seen.size) assetTexts.set(pathname,text);
    return text;
  }
  const transformed=text.replace(/(['"`(])((?:\.\/|\/)?(?:[\w-]+\/)*[\w.-]+\.(?:css|mjs|woff2|svg|png|jpe?g|webp|avif|mp4|webm|ico))(?=['"`)]|$)/g,
    (match,prefix,reference)=>{
      const target=reference.startsWith('/') ? reference : posix.normalize(posix.join(posix.dirname(pathname),reference));
      return publicPath(target) ? prefix+reference+'?v='+assetVersion(target,new Set(seen).add(pathname)) : match;
    });
  if (!seen.size) assetTexts.set(pathname,transformed);
  return transformed;
}
function assetVersion(pathname,seen=new Set()) {
  if (assetVersions.has(pathname)) return assetVersions.get(pathname);
  const path=publicPath(pathname);
  if (!path) return '';
  const body=/\.(?:css|mjs)$/.test(pathname) && !seen.has(pathname) ? assetText(pathname,seen) : readFileSync(path);
  const version=createHash('sha256').update(body).digest('hex').slice(0,16);
  if (!seen.size) assetVersions.set(pathname,version);
  return version;
}
function versioned(pathname) {
  return publicPath(pathname) ? pathname+'?v='+assetVersion(pathname) : pathname;
}
function versionHTML(html) {
  return html.replace(/((?:href|src)=["'])(\/(?:[\w-]+\/)*[\w-]+\.(?:css|mjs|woff2|svg|png|jpe?g|webp|avif|mp4|webm|ico))(["'])/g,
      (match,prefix,pathname,suffix)=>prefix+versioned(pathname)+suffix)
    .replace(/(content="https:\/\/jimmysudekum\.com)(\/media\/[\w-]+\.(?:png|jpe?g|webp|avif))(")/g,
      (match,prefix,pathname,suffix)=>prefix+versioned(pathname)+suffix);
}
function versionContent(content) {
  const copy=structuredClone(content);
  for (const project of copy.projects) {
    for (const key of ['film','poster','loop','loopPhone']) {
      const value=project[key];
      if (typeof value==='string' && value.startsWith('/') && !value.startsWith('/uploads/')) project[key]=versioned(value);
    }
  }
  return copy;
}
template=versionHTML(template);

const id = () => randomBytes(20).toString('hex');
const escape = s => String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
const oldPages = ['/about','/squareenix','/yla','/doordash','/amazon','/espn','/airtable'];
const localHosts = ['localhost','127.0.0.1','[::1]'];
const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };

function send(res,status,body,type='application/json',req=null) {
  const text=typeof body === 'string' ? body : JSON.stringify(body);
  const headers={'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'};
  if (req?.headers['accept-encoding']?.includes('gzip') && text.length>1024) {
    const compressed=gzipSync(text);
    headers['Content-Encoding']='gzip';
    headers['Content-Length']=compressed.length;
    headers.Vary='Accept-Encoding';
    res.writeHead(status,headers);
    return res.end(req.method==='HEAD' ? undefined : compressed);
  }
  res.writeHead(status,headers);
  res.end(text);
}
async function json(req,limit=2_000_000) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'Use JSON.');
  const parts=[];
  let size=0;
  for await (const part of req) {
    if ((size+=part.length)>limit) fail(413,'Request too large.');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString()); }
  catch { fail(400,'Invalid JSON.'); }
}
function file(req,res,path,immutable=false,isVersioned=false) {
  const ext = path.split('.').at(-1).toLowerCase();
  const stat = statSync(path,{throwIfNoEntry:false});
  if (!Object.hasOwn(types,ext) || !stat?.isFile()) fail(404,'File not found.');
  const pathname='/'+relative(publicRoot,path).split('\\').join('/');
  const local=path.startsWith(publicRoot+'/');
  const textAsset=local && /\.(?:css|mjs|svg|txt)$/.test(pathname);
  const body=textAsset ? Buffer.from(/\.(?:css|mjs)$/.test(pathname) ? assetText(pathname) : readFileSync(path,'utf8')) : null;
  const size=body?.length ?? stat.size;
  const baseEtag=local ? assetVersion(pathname) : path.split('/').at(-1);
  const gzip=textAsset && !req.headers.range && req.headers['accept-encoding']?.includes('gzip');
  const etag='"'+baseEtag+(gzip?'-gzip':'')+'"';
  const headers = {'Content-Type':types[ext],'Accept-Ranges':'bytes',
    'Cache-Control':immutable||isVersioned?'public,max-age=31536000,immutable':'no-cache',
    'ETag':etag,'Last-Modified':stat.mtime.toUTCString()};
  if (!req.headers.range && [etag,'*'].includes(req.headers['if-none-match'])) {
    res.writeHead(304,headers);
    return res.end();
  }
  let start=0, end=size-1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    start=range[1] ? Number(range[1]) : Math.max(size-Number(range[2]),0);
    if (range[1] && range[2]) end=Math.min(end,Number(range[2]));
    if (start>end || start<0) {
      res.writeHead(416,{'Content-Range':'bytes */'+size});
      return res.end();
    }
    headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  }
  if (gzip) {
    if (!compressedAssets.has(pathname)) compressedAssets.set(pathname,gzipSync(body));
    const compressed=compressedAssets.get(pathname);
    headers['Content-Encoding']='gzip';
    headers['Content-Length']=compressed.length;
    headers.Vary='Accept-Encoding';
    delete headers['Accept-Ranges'];
    res.writeHead(200,headers);
    return res.end(req.method==='HEAD' ? undefined : compressed);
  }
  headers['Content-Length']=end-start+1;
  res.writeHead(range?206:200, headers);
  if (req.method==='HEAD') return res.end();
  if (body) return res.end(body.subarray(start,end+1));
  const stream = createReadStream(path,{start,end});
  res.on('close',()=>stream.destroy());
  stream.on('error',()=>res.destroy()).pipe(res);
}
function detect(bytes) {
  if (bytes.subarray(0,3).toString('hex')==='ffd8ff') return 'jpg';
  if (bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return 'png';
  if (bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP') return 'webp';
  if (bytes.subarray(0,4).toString('hex')==='1a45dfa3') return 'webm';
  if (bytes.subarray(4,8).toString()==='ftyp' && /^(iso.|mp4.|avc1|M4V )$/.test(bytes.subarray(8,12).toString())) return 'mp4';
  fail(415,'Use a JPG, PNG, WebP, MP4 or WebM file.');
}
async function upload(req,folder) {
  const size = Number(req.headers['content-length']);
  if (!size || size>512*1024*1024) fail(413,'Choose a file up to 512 MB.');
  const name = id();
  const tmp=join(folder,name+'.part');
  const writer=createWriteStream(tmp,{flags:'wx'});
  let prefix=Buffer.alloc(0), total=0;
  let problem;
  writer.on('error',e=>problem=e);
  try {
    for await (const chunk of req) {
      if ((total+=chunk.length)>size) fail(413,'File too large.');
      if (prefix.length<32) prefix=Buffer.concat([prefix,chunk.subarray(0,32)]);
      if (problem) throw problem;
      if (!writer.write(chunk)) await once(writer,'drain');
    }
    if (problem) throw problem;
    writer.end();
    await once(writer,'finish');
    if (total!==size) fail(400,'Incomplete upload.');
    const result=name+'.'+detect(prefix);
    renameSync(tmp,join(folder,result));
    return '/uploads/'+result;
  } finally {
    writer.destroy();
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}

export function createPortfolio({dataDir=resolve(process.env.DATA_DIR || join(root,'data')),
    password=process.env.ADMIN_PASSWORD || '',local=false,lookup}={}) {
  const folder=join(dataDir,'uploads');
  mkdirSync(folder,{recursive:true});
  const path=join(dataDir,'content.json');
  let state=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):
    {version:0,content:JSON.parse(load('portfolio.json')),previous:null};
  const issue=validate(state.content);
  if (issue) throw new Error(issue);
  const sessions=new Map(), attempts=new Map();
  const traffic=createTraffic(dataDir,{lookup});
  function publish(content) {
    const error=validate(content);
    if (error) fail(400,error);
    for (const p of content.projects) {
      for (const key of ['film','poster','loop']) {
        const url=p[key];
        if (url.startsWith('/') && !existsSync(join(url.startsWith('/uploads/')?dataDir:join(root,'public'),url))) {
          fail(400,'Missing file on '+p.title+'. Please upload it again.');
        }
      }
    }
    // One atomic rename includes the previous edition. Reads never see partial JSON.
    const next={version:state.version+1,content,previous:state.content};
    writeFileSync(path+'.tmp', JSON.stringify(next,null,2),{mode:0o600,flush:true});
    renameSync(path+'.tmp',path);
    state=next;
  }
  return http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost');
      const page=url.pathname;
      const method=req.method;
      const read=['GET','HEAD'].includes(method);
      const host=req.headers.host;
      const here=local && localHosts.includes(new URL('http://'+host).hostname)
        && !req.headers.forwarded && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'];
      const token = /(?:^|; *)studio=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      const loggedIn=(!password && here) || sessions.get(token)>Date.now();
      if (req.headers['x-forwarded-proto']==='https' || req.socket.encrypted)
        res.setHeader('Strict-Transport-Security','max-age=31536000');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
      res.setHeader('Content-Security-Policy',[
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
        "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
        "img-src 'self' https: blob:", "media-src 'self' blob: https:", "worker-src 'self' blob:", "connect-src 'self' https:"
      ].join('; '));
      if (read && host?.startsWith('www.')) {
        res.writeHead(301,{Location:'https://'+host.slice(4)+req.url});
        return res.end();
      }
      if (read && oldPages.includes(page)) {
        res.writeHead(301,{Location:'/'});
        return res.end();
      }
      if (read && ['/', '/more-work','/more-work/'].includes(page)) {
        const content=versionContent({...state.content,projects:state.content.projects.filter(p=>p.place!=='hidden')});
        // Keep the address out of the page source so simple bots can't copy it. site.mjs decodes it.
        const {email,...rest}=content;
        const data=JSON.stringify({...rest,email:'',emailCode:Buffer.from(email).toString('base64')}).replaceAll('<','\\u003c');
        // Put the words in the HTML itself so search engines can read them without running scripts.
        const work=content.projects.filter(p=>p.place==='grid')
          .map(p=>'<p>'+escape([p.title,p.agency,p.director,p.description].filter(Boolean).join(', '))+'</p>').join('');
        let html=template.replace('</head>',()=>'<style id="design">'+designCSS(content.style)+'</style></head>')
          .replace('<!--content-->',()=>data)
          .replace('<h2></h2><p></p>',()=>'<h2>'+escape(content.headline)+'</h2><p>'+escape(content.bio)+'</p>')
          .replace('<div class="grid"></div>',()=>'<div class="grid">'+work+'</div>');
        if (page!=='/') html=html.replace('<title>Jimmy Sudekum | Video','<title>More Work | Jimmy Sudekum, Video')
          .replace('href="https://jimmysudekum.com/"','href="https://jimmysudekum.com/more-work"');
        traffic.record(req,url,page==='/'?'/':'/more-work');
        return send(res,200,html,'text/html',req);
      }
      if (read && ['/admin','/admin/'].includes(page)) {
        res.setHeader('X-Robots-Tag','noindex');
        return send(res,200,versionHTML(load('admin.html')),'text/html',req);
      }
      if (read && /^\/(?:fonts\/|logos\/|media\/|vendor\/)?[\w-]+(?:\.[\w-]+)+$/.test(page))
        return file(req,res,join(root,'public',page),false,url.searchParams.get('v')===assetVersion(page));
      if (read && /^\/uploads\/[a-f0-9]{40}\.(jpg|png|webp|mp4|webm)$/.test(page))
        return file(req,res,join(dataDir,page),true);
      if (!page.startsWith('/api/')) fail(404,'Not found.');
      if (!here && !password) fail(403,'Publishing is disabled. Configure ADMIN_PASSWORD on the server.');
      if (!read) {
        let origin;
        try {origin=new URL(req.headers.origin);} catch {}
        if (!origin || origin.host!==host || !['http:','https:'].includes(origin.protocol) ||
           req.headers['x-portfolio']!=='editor') fail(403,'Open the editor on this site.');
      }
      const secure=req.headers['x-forwarded-proto']==='https' || req.headers.origin?.startsWith('https:');
      const cookie='; Path=/api/; SameSite=Strict; HttpOnly'+(secure?'; Secure':'');
      if (page==='/api/login' && method==='POST' && password) {
        const {password:guess}=await json(req,1024);
        const ip=req.socket.remoteAddress;
        const recent=(attempts.get(ip)||[]).filter(t=>t>Date.now()-60000);
        if (recent.length>=10) fail(429,'Wait a minute before trying again.');
        const supplied=Buffer.from(String(guess)), expected=Buffer.from(password);
        if (supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) {
          attempts.set(ip,[...recent,Date.now()]);
          fail(401,'That password did not match.');
        }
        attempts.delete(ip);
        for (const [key,end] of sessions) if (end<Date.now()) sessions.delete(key);
        const key=id();
        sessions.set(key,Date.now()+43200000);
        // The second cookie keeps your own visits out of the statistics.
        res.setHeader('Set-Cookie',['studio='+key+cookie+'; Max-Age=43200',
          'owner=1; Path=/; SameSite=Lax; HttpOnly; Max-Age=31536000'+(secure?'; Secure':'')]);
        return send(res,200,{ok:true});
      }
      if (!loggedIn) fail(401,'Sign in to edit.');
      if (page==='/api/logout' && method==='POST') {
        sessions.delete(token);
        res.setHeader('Set-Cookie','studio='+cookie+'; Max-Age=0');
        return send(res,200,{ok:true});
      }
      if (page==='/api/traffic' && method==='GET') {
        const days=Number(url.searchParams.get('days'));
        return send(res,200,await traffic.report([1,7,30,90,365].includes(days)?days:30));
      }
      if (page==='/api/upload' && method==='POST') return send(res,201,{url:await upload(req,folder)});
      if (page==='/api/manage' && ['GET','PUT'].includes(method)) {
        if (method==='PUT') {
          const update=await json(req);
          if (update.version!==state.version) fail(409,'The site changed in another tab. Reload before publishing.');
          publish(update.restore ? state.previous : update.content);
        }
        return send(res,200,{version:state.version,content:state.content,canRestore:!!state.previous,login:!!password});
      }
      fail(404,'Not found.');
    } catch (e) {
      if (!e.status) console.error(e.message);
      if (!res.headersSent) send(res,e.status || 500,{error:e.status?e.message:'The server could not complete this request.'});
      else res.destroy();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const host=process.env.HOST || '127.0.0.1';
  const port=Number(process.env.PORT || 4173);
  const local=localHosts.includes(host) && process.env.NODE_ENV!=='production';
  const server=createPortfolio({local});
  server.requestTimeout=15*60*1000;
  server.listen(port,host,()=>console.log('Portfolio running at http://'+host+':'+server.address().port+'  •  Editor at /admin'));
}
