// Authenticated Editor helper: read public metadata for a pasted video link.
// This is deliberately narrow. It only fetches HTTPS pages on public hosts,
// caps response size/time/redirects, and returns plain text fields.
//
// SSRF note: each hop is resolved exactly once, every returned address is
// checked to be globally routable, and that validated address set is pinned
// into the HTTPS connection through a custom `lookup`. The request keeps the
// original hostname in `host`/`hostname`, the Host header, and TLS
// `servername`, so SNI and certificate verification still use the hostname
// while the socket can only connect to an address validated above. A second,
// attacker-controlled DNS answer (rebinding) is therefore never consulted
// for a hop that has already been validated.
import {lookup as dnsLookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {isIP} from 'node:net';
import {createBrotliDecompress,createGunzip,createInflate} from 'node:zlib';

const MAX_RESPONSE_BYTES=1_500_000;
const DEFAULT_TIMEOUT_MS=8000;
const MAX_REDIRECTS=5;
const BLOCKED_MESSAGE='That video link cannot be read automatically.';
const METADATA_MESSAGE='The video source did not return metadata.';

const clean = (value, max=1200) => String(value || '')
  .replace(/<[^>]*>/g,' ')
  .replace(/&(#\d+|#x[0-9a-f]+|amp|quot|apos|lt|gt|nbsp);/gi, (m,entity)=>{
    if (entity[0]==='#') return String.fromCodePoint(parseInt(entity.slice(entity[1]==='x'?2:1),entity[1]==='x'?16:10));
    return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[entity.toLowerCase()] || m;
  })
  .replace(/\s+/g,' ').trim().slice(0,max);

// --- Address classification -------------------------------------------------
// Only globally routable unicast addresses may be connected to. Everything
// else (private, loopback, link-local, CGNAT, documentation, benchmarking,
// multicast, reserved, unspecified, and transition forms embedding a
// non-public IPv4 address) is rejected. The check is numeric, never string
// prefix matching, so alternate spellings such as ::ffff:7f00:1 cannot slip
// past it.

function parseIPv4(address) {
  const parts=String(address).split('.');
  if (parts.length!==4) return null;
  let value=0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part)>255) return null;
    value=((value<<8)|Number(part))>>>0;
  }
  return value;
}

// IANA IPv4 special-purpose ranges that must never be a metadata target.
// [network, prefix length]; 240.0.0.0/4 also covers 255.255.255.255.
const BLOCKED_IPV4_RANGES=[
  ['0.0.0.0',8],        // "this host on this network" / unspecified
  ['10.0.0.0',8],       // private
  ['100.64.0.0',10],    // CGNAT shared address space
  ['127.0.0.0',8],      // loopback
  ['169.254.0.0',16],   // link-local
  ['172.16.0.0',12],    // private
  ['192.0.0.0',24],     // IETF protocol assignments (DS-Lite, PCP/TURN anycast, ...)
  ['192.0.2.0',24],     // TEST-NET-1 documentation
  ['192.31.196.0',24],  // AS112 anycast
  ['192.52.193.0',24],  // AMT anycast
  ['192.88.99.0',24],   // deprecated 6to4 relay anycast
  ['192.168.0.0',16],   // private
  ['192.175.48.0',24],  // direct delegation AS112 anycast
  ['198.18.0.0',15],    // benchmarking
  ['198.51.100.0',24],  // TEST-NET-2 documentation
  ['203.0.113.0',24],   // TEST-NET-3 documentation
  ['224.0.0.0',4],      // multicast
  ['240.0.0.0',4]       // reserved, including limited broadcast
].map(([network,prefix])=>({
  network:parseIPv4(network),
  mask:(0xffffffff<<(32-Number(prefix)))>>>0
}));

function isPublicIPv4Value(value) {
  return value!==null &&
    !BLOCKED_IPV4_RANGES.some(({network,mask})=>(value&mask)>>>0===network);
}

function parseIPv6(address) {
  let input=String(address).toLowerCase();
  if (input.includes('%')) return null; // Zone IDs are interface-local.
  if (input.includes('.')) {
    const colon=input.lastIndexOf(':');
    const embedded=colon<0 ? null : parseIPv4(input.slice(colon+1));
    if (embedded===null) return null;
    input=input.slice(0,colon+1)+(embedded>>>16).toString(16)+':'+
      (embedded&0xffff).toString(16);
  }
  const halves=input.split('::');
  if (halves.length>2) return null;
  const parsePart=part=>{
    if (part==='') return [];
    const groups=[];
    for (const group of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      groups.push(parseInt(group,16));
    }
    return groups;
  };
  if (halves.length===1) {
    const groups=parsePart(halves[0]);
    return groups && groups.length===8 ? groups : null;
  }
  const left=parsePart(halves[0]);
  const right=parsePart(halves[1]);
  if (!left || !right || left.length+right.length>=8) return null;
  return [...left,...Array(8-left.length-right.length).fill(0),...right];
}

export function isPublicAddress(address) {
  const family=isIP(address);
  if (family===4) return isPublicIPv4Value(parseIPv4(address));
  if (family!==6) return false;
  const g=parseIPv6(address);
  if (!g) return false;
  const embedded=((g[6]<<16)|g[7])>>>0;
  // Transition forms are judged by the IPv4 address they embed, so a mapped,
  // translated, NAT64, or 6to4 spelling of a private/reserved address is
  // blocked exactly like the plain IPv4 form.
  if (g.slice(0,5).every(group=>group===0) && g[5]===0xffff)
    return isPublicIPv4Value(embedded); // ::ffff:0:0/96 IPv4-mapped
  if (g.slice(0,4).every(group=>group===0) && g[4]===0xffff && g[5]===0)
    return isPublicIPv4Value(embedded); // ::ffff:0:0:0/96 IPv4-translated
  if (g[0]===0x0064 && g[1]===0xff9b) {
    if (g[2]===0x0001) return false; // 64:ff9b:1::/48 local-use NAT64
    if (g.slice(2,6).every(group=>group===0))
      return isPublicIPv4Value(embedded); // 64:ff9b::/96 well-known NAT64
    return false;
  }
  if (g[0]===0x2002) // 2002::/16 6to4, IPv4 embedded in groups 1-2
    return isPublicIPv4Value(((g[1]<<16)|g[2])>>>0);
  // Everything outside global unicast 2000::/3 is rejected here: unspecified
  // ::, loopback ::1, IPv4-compatible ::/96, discard-only 100::/64, SRv6
  // 5f00::/16, unique-local fc00::/7, link-local fe80::/10, deprecated
  // site-local fec0::/10, multicast ff00::/8, and unallocated space.
  if ((g[0]&0xe000)!==0x2000) return false;
  // Special-purpose ranges inside global unicast:
  if (g[0]===0x2001 && g[1]<0x0200) return false; // 2001::/23 IETF protocol assignments (Teredo, benchmarking 2001:2::/48, AMT, ORCHID, ...)
  if (g[0]===0x2001 && g[1]===0x0db8) return false; // 2001:db8::/32 documentation
  if (g[0]===0x2620 && g[1]===0x004f && g[2]===0x8000) return false; // AS112 anycast
  if (g[0]===0x3fff && (g[1]&0xf000)===0) return false; // 3fff::/20 documentation
  return true;
}

// --- Target resolution (once per hop) ---------------------------------------

function normalizeTimeout(timeoutMs) {
  return Number.isFinite(timeoutMs) && timeoutMs>0
    ? Math.min(timeoutMs,DEFAULT_TIMEOUT_MS)
    : DEFAULT_TIMEOUT_MS;
}

function parseTarget(raw) {
  let url;
  try { url=new URL(raw); } catch { throw new Error('Paste a valid video link first.'); }
  if (url.protocol!=='https:' || url.username || url.password)
    throw new Error('Video metadata links need to start with https://.');
  const bracketed=url.hostname.startsWith('[');
  const hostname=(bracketed ? url.hostname.slice(1,-1) : url.hostname)
    .toLowerCase().replace(/\.$/,'');
  const port=url.port ? Number(url.port) : 443;
  if (!hostname || hostname.includes('%') || !Number.isInteger(port) ||
      port<1 || port>65535 || hostname==='localhost' ||
      hostname.endsWith('.localhost') || hostname.endsWith('.local') ||
      hostname.endsWith('.internal') || hostname==='home.arpa' ||
      hostname.endsWith('.home.arpa'))
    throw new Error(BLOCKED_MESSAGE);
  if (isIP(hostname) && !isPublicAddress(hostname))
    throw new Error(BLOCKED_MESSAGE);
  const hostHeader=(bracketed ? '['+hostname+']' : hostname)+
    (port===443 ? '' : ':'+port);
  return {url,hostname,port,hostHeader,path:(url.pathname||'/')+url.search};
}

function withTimeout(promise,timeoutMs) {
  let timer;
  const timeout=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error(METADATA_MESSAGE)),timeoutMs);
  });
  return Promise.race([Promise.resolve(promise),timeout])
    .finally(()=>clearTimeout(timer));
}

async function resolveTarget(raw,lookupImpl,timeoutMs) {
  const target=parseTarget(raw);
  if (isIP(target.hostname)) {
    return Object.freeze({...target,addresses:Object.freeze([
      Object.freeze({address:target.hostname,family:isIP(target.hostname)})
    ])});
  }
  let records;
  try {
    records=await withTimeout(
      lookupImpl(target.hostname,{all:true,verbatim:true}),timeoutMs);
  } catch { throw new Error(BLOCKED_MESSAGE); }
  if (!Array.isArray(records) || !records.length)
    throw new Error(BLOCKED_MESSAGE);
  const seen=new Set();
  const addresses=[];
  for (const record of records) {
    const address=typeof record==='string' ? record : record?.address;
    const family=isIP(address||'');
    // One non-public answer poisons the whole set: happy-eyeballs fallback
    // must never be able to reach it.
    if (!family || (record?.family && record.family!==family) ||
        !isPublicAddress(address))
      throw new Error(BLOCKED_MESSAGE);
    const key=family+'/'+address;
    if (!seen.has(key)) {
      seen.add(key);
      addresses.push(Object.freeze({address,family}));
    }
  }
  return Object.freeze({...target,addresses:Object.freeze(addresses)});
}

// The lookup handed to https.request. It never performs DNS: it only ever
// returns the addresses validated in resolveTarget, for the exact hostname
// that was validated. Node calls it either as lookup(host, options, cb) with
// options.all=true (autoSelectFamily / happy eyeballs, expecting an array of
// {address,family}) or expecting a single (address, family) callback; both
// forms are answered from the pinned set, honouring a family hint.
function pinnedLookup(target) {
  return function lookup(hostname,options,callback) {
    let opts=options;
    let cb=callback;
    if (typeof opts==='function') { cb=opts; opts={}; }
    const requested=String(hostname||'').toLowerCase()
      .replace(/^\[|\]$/g,'').replace(/\.$/,'');
    const family=opts?.family==='IPv4' ? 4 : opts?.family==='IPv6' ? 6 : opts?.family;
    queueMicrotask(()=>{
      const fail=code=>{
        const error=/** @type {Error & {code?:string,hostname?:unknown}} */ (new Error('getaddrinfo '+code+' '+hostname));
        error.code=code;
        error.hostname=hostname;
        cb(error);
      };
      if (requested!==target.hostname ||
          target.addresses.some(({address})=>!isPublicAddress(address)))
        return fail('ENOTFOUND');
      const matches=target.addresses
        .filter(address=>!family || address.family===family);
      if (!matches.length) return fail('EAI_ADDRFAMILY');
      if (opts?.all) cb(null,matches.map(address=>({...address})));
      else cb(null,matches[0].address,matches[0].family);
    });
  };
}

// --- Pinned HTTPS transport -------------------------------------------------
// requestImpl follows the node:https request(options, onResponse) contract:
// it returns a request object with .on('error'), .end(), and .destroy(err),
// and invokes onResponse with an IncomingMessage-like readable carrying
// statusCode and a plain headers object. The default is https.request; tests
// inject a fake so no real network is touched.

function decodedStream(response) {
  const encodings=String(response.headers?.['content-encoding'] || 'identity')
    .toLowerCase().split(',').map(value=>value.trim()).filter(Boolean);
  let stream=response;
  const transforms=[];
  // Content-Encoding lists codings in the order they were applied.
  for (const encoding of encodings.reverse()) {
    if (encoding==='identity') continue;
    const transform=encoding==='gzip' || encoding==='x-gzip' ? createGunzip()
      : encoding==='deflate' ? createInflate()
      : encoding==='br' ? createBrotliDecompress()
      : null;
    if (!transform) throw new Error(METADATA_MESSAGE);
    transforms.push(transform);
    stream=stream.pipe(transform);
  }
  return {stream,transforms};
}

async function readLimited(response) {
  const encoding=String(response.headers?.['content-encoding'] || 'identity')
    .toLowerCase().trim();
  const declared=Number(response.headers?.['content-length']);
  if ((encoding==='identity' || encoding==='') &&
      Number.isFinite(declared) && declared>MAX_RESPONSE_BYTES)
    throw new Error('That page is too large to read automatically.');
  const {stream,transforms}=decodedStream(response);
  const chunks=[];
  let total=0;
  let tooLarge=false;
  try {
    for await (const chunk of stream) {
      const buffer=Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total+=buffer.length; // Cap applies to the decoded body, as with fetch.
      if (total>MAX_RESPONSE_BYTES) { tooLarge=true; break; }
      chunks.push(buffer);
    }
  } catch (error) {
    response.destroy?.();
    for (const transform of transforms) transform.destroy();
    throw error;
  }
  if (tooLarge) {
    response.destroy?.();
    for (const transform of transforms) transform.destroy();
    throw new Error('That page is too large to read automatically.');
  }
  return Buffer.concat(chunks).toString('utf8');
}

function requestTarget(target,{accept,requestImpl,timeoutMs}) {
  return new Promise((resolve,reject)=>{
    let settled=false;
    let responded=false;
    let request;
    let response;
    const finish=value=>{
      if (settled) return;
      settled=true;
      clearTimeout(timer);
      resolve(value);
    };
    const fail=error=>{
      if (settled) return;
      settled=true;
      clearTimeout(timer);
      try { response?.destroy?.(); } catch { /* Already gone. */ }
      try { request?.destroy?.(error); } catch { /* Already gone. */ }
      reject(error);
    };
    // One deadline per hop, covering connect, TLS, headers, and body.
    const timer=setTimeout(()=>fail(new Error(METADATA_MESSAGE)),timeoutMs);
    const options={
      protocol:'https:',
      host:target.hostname,
      hostname:target.hostname,
      port:target.port,
      path:target.path,
      method:'GET',
      // No pooled socket can be reused for a different hop or origin.
      agent:false,
      // SNI + certificate identity stay on the hostname. For an IP literal
      // servername is left unset (no SNI) and Node verifies the certificate
      // against the literal in host, which was itself validated above.
      servername:isIP(target.hostname) ? undefined : target.hostname,
      lookup:pinnedLookup(target),
      autoSelectFamily:true,
      rejectUnauthorized:true,
      ALPNProtocols:['http/1.1'],
      headers:{
        host:target.hostHeader,
        accept,
        'accept-encoding':'br, gzip',
        'user-agent':'JimmySudekumPortfolioEditor/1.0 (+https://jimmysudekum.com)',
        connection:'close'
      }
    };
    try {
      request=requestImpl(options,async res=>{
        if (responded) { res.destroy?.(); return; }
        responded=true;
        response=res;
        try {
          const status=res.statusCode || 0;
          const headers=res.headers || {};
          if ([301,302,303,307,308].includes(status) ||
              status<200 || status>=300) {
            res.destroy?.();
            finish({status,headers,text:''});
            return;
          }
          finish({status,headers,text:await readLimited(res)});
        } catch (error) {
          fail(error?.message==='That page is too large to read automatically.'
            ? error : new Error(METADATA_MESSAGE));
        }
      });
    } catch {
      fail(new Error(METADATA_MESSAGE));
      return;
    }
    request?.on?.('error',()=>fail(new Error(METADATA_MESSAGE)));
    try { request?.end?.(); } catch { fail(new Error(METADATA_MESSAGE)); }
  });
}

async function fetchTarget(initialTarget,{lookupImpl,requestImpl,accept,timeoutMs}) {
  let target=initialTarget;
  for (let redirects=0; redirects<=MAX_REDIRECTS; redirects++) {
    const {status,headers,text}=await requestTarget(
      target,{accept,requestImpl,timeoutMs});
    if ([301,302,303,307,308].includes(status)) {
      const location=Array.isArray(headers.location)
        ? headers.location[0] : headers.location;
      if (!location || redirects===MAX_REDIRECTS)
        throw new Error('That video link redirected too many times.');
      let next;
      try { next=new URL(location,target.url).href; }
      catch { throw new Error(BLOCKED_MESSAGE); }
      // Every redirect hop is parsed, resolved, validated, and pinned afresh.
      target=await resolveTarget(next,lookupImpl,timeoutMs);
      continue;
    }
    if (status<200 || status>=300) throw new Error(METADATA_MESSAGE);
    return {url:target.url,text};
  }
  throw new Error('That video link redirected too many times.');
}

async function fetchPublic(raw,options) {
  const target=await resolveTarget(raw,options.lookupImpl,options.timeoutMs);
  return fetchTarget(target,options);
}

function durationSeconds(value) {
  if (Number.isFinite(Number(value)) && Number(value)>0) return Math.round(Number(value));
  const match=/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/i.exec(String(value||''));
  if (!match) return 0;
  return Math.round((+match[1]||0)*86400+(+match[2]||0)*3600+(+match[3]||0)*60+(+match[4]||0));
}
function dateOnly(value) {
  const match=/(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));
  return match ? match[0] : '';
}
function personName(value) {
  if (Array.isArray(value)) return personName(value[0]);
  if (value && typeof value==='object') return clean(value.name,120);
  return clean(value,120);
}
function creditFromText(text,label) {
  const match=new RegExp('(?:^|[\\n|•·])\\s*'+label+'\\s*[:\\-]\\s*(.+?)(?=\\n|\\.\\s|\\s+(?:Agency|Client|Director|Production company|Produced by)\\s*[:\\-]|$)','i').exec(text||'');
  return clean(match?.[1],120);
}
function finish(meta,sourceUrl) {
  const rawDescription=String(meta.description || '');
  const description=clean(rawDescription,1200);
  const author=clean(meta.author,120);
  const director=clean(meta.director,120) || creditFromText(rawDescription,'Director');
  const agency=clean(meta.agency,120) || creditFromText(rawDescription,'Agency') ||
    creditFromText(rawDescription,'Production company') || creditFromText(rawDescription,'Produced by');
  const client=clean(meta.client,120) || creditFromText(rawDescription,'Client');
  return {
    title:clean(meta.title,120),
    description,
    poster:clean(meta.poster,2048),
    author,
    agency:agency || (!director && author ? author : ''),
    director,
    client:client || agency || author,
    uploadDate:dateOnly(meta.uploadDate),
    year:Number(dateOnly(meta.uploadDate).slice(0,4)) || 0,
    duration:durationSeconds(meta.duration),
    source:sourceUrl
  };
}

export function metadataFromOEmbed(data,sourceUrl) {
  return finish({
    title:data?.title,
    description:data?.description,
    poster:data?.thumbnail_url,
    author:data?.author_name,
    uploadDate:data?.upload_date,
    duration:data?.duration
  },sourceUrl);
}

function metaTags(html) {
  const tags={};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag=match[0];
    const key=/(?:property|name|itemprop)=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const value=/content=["']([^"']*)["']/i.exec(tag)?.[1];
    if (key && value && !tags[key]) tags[key]=clean(value,2048);
  }
  return tags;
}
function jsonLd(html) {
  const objects=[];
  const visit=value=>{
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value!=='object') return;
    objects.push(value);
    if (value['@graph']) visit(value['@graph']);
  };
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1])); } catch { /* Ignore malformed structured data. */ }
  }
  return objects;
}

export function metadataFromHTML(html,sourceUrl) {
  const tags=metaTags(html);
  const objects=jsonLd(html);
  const video=objects.find(o=>/video/i.test(String(o['@type']||''))) || {};
  const titleTag=clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1],120);
  const thumbnail=Array.isArray(video.thumbnailUrl)?video.thumbnailUrl[0]:video.thumbnailUrl;
  return finish({
    title:video.name || tags['og:title'] || tags['twitter:title'] || titleTag,
    description:video.description || tags['og:description'] || tags.description || tags['twitter:description'],
    poster:thumbnail || tags['og:image'] || tags['twitter:image'],
    author:personName(video.author || video.creator || video.publisher) || tags.author,
    director:personName(video.director),
    uploadDate:video.uploadDate || video.datePublished || tags['article:published_time'],
    duration:video.duration
  },sourceUrl);
}

function filenameTitle(url) {
  const name=decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1)||'')
    .replace(/\.[a-z0-9]+$/i,'').replace(/[-_]+/g,' ').trim();
  return clean(name.replace(/\b\w/g,c=>c.toUpperCase()),120);
}

// lookupImpl/requestImpl are dependency-injection seams for tests; the
// defaults resolve once per hop and connect with the pinned https transport
// above. timeoutMs exists for tests and is clamped to the 8s ceiling.
export async function fetchVideoMetadata(raw,{
  lookupImpl=dnsLookup,
  requestImpl=httpsRequest,
  timeoutMs:timeoutOption=DEFAULT_TIMEOUT_MS
}={}) {
  const timeoutMs=normalizeTimeout(timeoutOption);
  // Resolved and validated once; the generic-page fetch below reuses this
  // pinned target instead of resolving the pasted host a second time.
  const target=await resolveTarget(raw,lookupImpl,timeoutMs);
  const url=target.url;
  const host=target.hostname.replace(/^(www\.|m\.)/,'');
  const oembed = ['youtube.com','youtu.be','youtube-nocookie.com'].includes(host)
    ? 'https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(url.href)
    : ['vimeo.com','player.vimeo.com'].includes(host)
      ? 'https://vimeo.com/api/oembed.json?width=1920&url='+encodeURIComponent(url.href)
      : '';
  if (oembed) {
    try {
      const {text}=await fetchPublic(oembed,{lookupImpl,requestImpl,timeoutMs,accept:'application/json'});
      const meta=metadataFromOEmbed(JSON.parse(text),url.href);
      if (meta.title || meta.poster) return meta;
    } catch { /* Fall through to the public page metadata. */ }
  }
  if (/\.(mp4|webm|m4v|m3u8)$/i.test(url.pathname))
    return finish({title:filenameTitle(url)},url.href);
  const {url:finalUrl,text}=await fetchTarget(target,{lookupImpl,requestImpl,timeoutMs,accept:'text/html,application/xhtml+xml'});
  const meta=metadataFromHTML(text,finalUrl.href);
  if (!meta.title && !meta.description && !meta.poster)
    throw new Error('No title, description, or cover was available from that link.');
  return meta;
}
