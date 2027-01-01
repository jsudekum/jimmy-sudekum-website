// Visit statistics for the Editor. IP addresses are looked up and then thrown away, never stored.
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, statSync, existsSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const BOTS=/bot|crawl|spider|slurp|preview|externalhit|curl|wget|python|headless|monitor|uptime|scan|http-?client/i;
const LIMIT=20*1024*1024;

// DB-IP Lite databases. Without them (no npm install) visits are still counted, just without places.
async function geoLookup() {
  try {
    const {Reader}=await import('maxmind');
    const require=createRequire(import.meta.url);
    const open=(pack,file)=>new Reader(readFileSync(join(dirname(require.resolve(pack+'/package.json')),file)));
    const set=name=>{
      const pack='@ip-location-db/dbip-'+name+'-mmdb';
      return {v4:open(pack,'dbip-'+name+'-ipv4.mmdb'),v6:open(pack,'dbip-'+name+'-ipv6.mmdb')};
    };
    const city=set('city'), asn=set('asn');
    return ip=>{
      const family=ip.includes(':')?'v6':'v4';
      const place=/** @type {Record<string,string>|null} */ (city[family].get(ip)), network=/** @type {Record<string,string>|null} */ (asn[family].get(ip));
      return {city:place?.city, region:place?.state1, country:place?.country_code, org:network?.autonomous_system_organization};
    };
  } catch (e) {
    console.error('Visitor locations unavailable: '+e.message);
    return ()=>({});
  }
}

/** @param {string} dataDir @param {{lookup?:Function}} [options] */
export function createTraffic(dataDir,{lookup}={}) {
  const path=join(dataDir,'traffic.jsonl'), keyPath=join(dataDir,'traffic.key');
  if (!existsSync(keyPath)) writeFileSync(keyPath,randomBytes(32),{mode:0o600});
  const key=readFileSync(keyPath);
  const geo=lookup?Promise.resolve(lookup):geoLookup();
  let queue=Promise.resolve();

  async function write(visit,ip) {
    let place={};
    try { place=(await geo)(ip) || {}; } catch { /* Unknown or local address. */ }
    if ((statSync(path,{throwIfNoEntry:false})?.size || 0)>LIMIT) { // Keep the newer half.
      const lines=readFileSync(path,'utf8').split('\n');
      writeFileSync(path+'.tmp',lines.slice(lines.length/2).join('\n'),{mode:0o600});
      renameSync(path+'.tmp',path);
    }
    await appendFile(path,JSON.stringify({...visit,...place})+'\n',{mode:0o600});
  }

  function record(req,url,page) {
    const agent=req.headers['user-agent'] || '';
    if (req.method!=='GET' || !agent || BOTS.test(agent) || url.searchParams.has('preview')) return;
    if (/prefetch|prerender/.test(req.headers['sec-purpose'] || req.headers.purpose || '')) return;
    if (/(?:^|; *)owner=1/.test(req.headers.cookie || '')) return; // Signed-in browsers are you.
    const ip=String(req.headers['x-real-ip'] || req.socket.remoteAddress || '').replace(/^::ffff:/,'');
    const now=new Date();
    // The same person gets a new code each day, so nobody is followed across days.
    const visitor=createHmac('sha256',key).update([now.toISOString().slice(0,10),ip,agent].join('|')).digest('hex').slice(0,16);
    let source=url.searchParams.get('ref') || url.searchParams.get('utm_source') || '';
    if (!source) {
      try {
        const from=new URL(req.headers.referer).hostname.replace(/^www\./,'');
        if (from!==String(req.headers.host).replace(/^www\./,'').split(':')[0]) source=from;
      } catch { /* Typed the address, or the sender hid it. */ }
    }
    const device=/iPad|Tablet/i.test(agent)?'Tablet':/Mobi|iPhone|Android/i.test(agent)?'Phone':'Computer';
    const browser=[['Edg','Edge'],['OPR','Opera'],['Instagram','Instagram'],['LinkedInApp','LinkedIn'],['Firefox|FxiOS','Firefox'],['Chrome|CriOS','Chrome'],['Safari','Safari']]
      .find(([match])=>new RegExp(match).test(agent))?.[1] || 'Other';
    const visit={t:now.toISOString(),page,v:visitor,source:source.slice(0,80),device,browser};
    queue=queue.then(()=>write(visit,ip)).catch(e=>console.error('Visit not saved: '+e.message));
  }

  async function report(days) {
    await queue;
    const since=new Date(Date.now()-(days-1)*86400000).toISOString().slice(0,10);
    const visits=[];
    for (const line of existsSync(path)?readFileSync(path,'utf8').split('\n'):[]) {
      try { const visit=JSON.parse(line); if (visit.t>=since) visits.push(visit); } catch { /* Blank or cut off. */ }
    }
    const names=new Intl.DisplayNames(['en'],{type:'region'});
    const place=v=>{
      let country=v.country;
      try { country=names.of(v.country); } catch { /* Keep the stored country code. */ }
      return [v.city,v.region,country].filter(Boolean).join(', ');
    };
    // Each list counts visitors (one person on one day), not page loads.
    const top=label=>{
      const groups=new Map();
      for (const v of visits) {
        const name=label(v);
        if (name) groups.set(name,(groups.get(name) || new Set()).add(v.v));
      }
      return [...groups].map(([name,set])=>({name,count:set.size})).sort((a,b)=>b.count-a.count).slice(0,10);
    };
    return {
      views:visits.length,
      visitors:new Set(visits.map(v=>v.v)).size,
      places:top(place),
      sources:top(v=>v.source || 'Direct or unknown'),
      networks:top(v=>v.org),
      pages:top(v=>v.page==='/'?'Home':'More Work'),
      devices:top(v=>v.device),
      recent:visits.slice(-50).reverse().map(v=>({t:v.t,place:place(v),org:v.org || '',source:v.source,page:v.page,device:v.device,browser:v.browser}))
    };
  }
  return {record,report};
}
