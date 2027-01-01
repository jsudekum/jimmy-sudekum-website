// Authenticated Editor helper: read public metadata for a pasted video link.
// This is deliberately narrow. It only fetches HTTPS pages on public hosts,
// caps response size/time/redirects, and returns plain text fields.
import {lookup as dnsLookup} from 'node:dns/promises';
import {isIP} from 'node:net';

const clean = (value, max=1200) => String(value || '')
  .replace(/<[^>]*>/g,' ')
  .replace(/&(#\d+|#x[0-9a-f]+|amp|quot|apos|lt|gt|nbsp);/gi, (m,entity)=>{
    if (entity[0]==='#') return String.fromCodePoint(parseInt(entity.slice(entity[1]==='x'?2:1),entity[1]==='x'?16:10));
    return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[entity.toLowerCase()] || m;
  })
  .replace(/\s+/g,' ').trim().slice(0,max);

function privateIP(address) {
  if (!isIP(address)) return true;
  if (isIP(address)===4) {
    const [a,b]=address.split('.').map(Number);
    return a===0 || a===10 || a===127 || (a===169&&b===254) ||
      (a===172&&b>=16&&b<=31) || (a===192&&b===168) || a>=224;
  }
  const ip=address.toLowerCase();
  return ip==='::1' || ip.startsWith('fe8') || ip.startsWith('fe9') ||
    ip.startsWith('fea') || ip.startsWith('feb') || ip.startsWith('fc') ||
    ip.startsWith('fd') || ip.startsWith('ff') || ip.startsWith('::ffff:127.') ||
    ip.startsWith('::ffff:10.') || ip.startsWith('::ffff:192.168.');
}

async function publicURL(raw, lookupImpl) {
  let url;
  try { url=new URL(raw); } catch { throw new Error('Paste a valid video link first.'); }
  if (url.protocol!=='https:' || url.username || url.password)
    throw new Error('Video metadata links need to start with https://.');
  const host=url.hostname.toLowerCase().replace(/\.$/,'');
  if (!host || host==='localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal'))
    throw new Error('That video link cannot be read automatically.');
  if (isIP(host)) {
    if (privateIP(host)) throw new Error('That video link cannot be read automatically.');
  } else {
    const records=await lookupImpl(host,{all:true,verbatim:true}).catch(()=>[]);
    if (!records.length || records.some(r=>privateIP(r.address)))
      throw new Error('That video link cannot be read automatically.');
  }
  return url;
}

async function readLimited(response, max=1_500_000) {
  const reader=response.body?.getReader();
  if (!reader) return '';
  const chunks=[]; let total=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    total+=value.length;
    if (total>max) { await reader.cancel(); throw new Error('That page is too large to read automatically.'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchPublic(raw,{fetchImpl,lookupImpl,accept}) {
  let url=await publicURL(raw,lookupImpl);
  for (let redirects=0; redirects<=5; redirects++) {
    const response=await fetchImpl(url,{
      redirect:'manual',
      signal:AbortSignal.timeout(8000),
      headers:{accept,'user-agent':'JimmySudekumPortfolioEditor/1.0 (+https://jimmysudekum.com)'}
    });
    if ([301,302,303,307,308].includes(response.status)) {
      const location=response.headers.get('location');
      if (!location || redirects===5) throw new Error('That video link redirected too many times.');
      url=await publicURL(new URL(location,url).href,lookupImpl);
      continue;
    }
    if (!response.ok) throw new Error('The video source did not return metadata.');
    return {url,response,text:await readLimited(response)};
  }
  throw new Error('That video link redirected too many times.');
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

export async function fetchVideoMetadata(raw,{fetchImpl=fetch,lookupImpl=dnsLookup}={}) {
  const url=await publicURL(raw,lookupImpl);
  const host=url.hostname.replace(/^(www\.|m\.)/,'');
  const oembed = ['youtube.com','youtu.be','youtube-nocookie.com'].includes(host)
    ? 'https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(url.href)
    : ['vimeo.com','player.vimeo.com'].includes(host)
      ? 'https://vimeo.com/api/oembed.json?width=1920&url='+encodeURIComponent(url.href)
      : '';
  if (oembed) {
    try {
      const {text}=await fetchPublic(oembed,{fetchImpl,lookupImpl,accept:'application/json'});
      const meta=metadataFromOEmbed(JSON.parse(text),url.href);
      if (meta.title || meta.poster) return meta;
    } catch { /* Fall through to the public page metadata. */ }
  }
  if (/\.(mp4|webm|m4v|m3u8)$/i.test(url.pathname))
    return finish({title:filenameTitle(url)},url.href);
  const {url:finalUrl,text}=await fetchPublic(url.href,{fetchImpl,lookupImpl,accept:'text/html,application/xhtml+xml'});
  const meta=metadataFromHTML(text,finalUrl.href);
  if (!meta.title && !meta.description && !meta.poster)
    throw new Error('No title, description, or cover was available from that link.');
  return meta;
}
