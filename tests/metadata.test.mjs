import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {fetchVideoMetadata,isPublicAddress} from '../metadata.mjs';

const PUBLIC_V4='93.184.216.34';
const PUBLIC_V6='2606:2800:220:1:248:1893:25c8:1946';
const html=(title='A Film')=>'<html><head>'+
  `<meta property="og:title" content="${title}">`+
  '<meta property="og:description" content="A description.">'+
  '<meta property="og:image" content="https://example.com/cover.jpg">'+
  '</head><body></body></html>';

function response(body,{status=200,headers={}}={}) {
  const res=Readable.from([Buffer.isBuffer(body) ? body : Buffer.from(body)]);
  res.statusCode=status;
  res.headers=headers;
  return res;
}

// Fake https.request: records options, runs handler on end(), and never
// touches the network. Handler may return a response, return null to hang,
// or throw to simulate a transport error.
function fakeTransport(handler) {
  const calls=[];
  const requests=[];
  const requestImpl=(options,onResponse)=>{
    const call={options};
    calls.push(call);
    const req=new EventEmitter();
    req.destroyedWith=undefined;
    req.end=()=>{
      queueMicrotask(async()=>{
        try {
          const result=await handler(options,calls.length,call);
          if (result) onResponse(result);
        } catch (error) { req.emit('error',error); }
      });
    };
    req.destroy=error=>{
      req.destroyedWith=error || true;
      if (error) queueMicrotask(()=>req.emit('error',error));
      return req;
    };
    requests.push(req);
    return req;
  };
  return {calls,requests,requestImpl};
}

function fakeLookup(answers) {
  const calls=[];
  const lookupImpl=async(host,options)=>{
    calls.push({host,options});
    const answer=typeof answers==='function'
      ? answers(host,calls.length) : answers[host];
    if (!answer) throw new Error('ENOTFOUND '+host);
    return answer;
  };
  return {calls,lookupImpl};
}

const publicLookup=host=>fakeLookup({
  [host]:[{address:PUBLIC_V4,family:4}]
});

function callLookup(lookup,host,options) {
  return new Promise((resolve,reject)=>{
    lookup(host,options,(error,address,family)=>{
      if (error) reject(error);
      else resolve(options?.all ? address : {address,family});
    });
  });
}

test('public metadata connects only to validated addresses with hostname TLS options',async()=>{
  const dns=fakeLookup({'example.com':[
    {address:PUBLIC_V4,family:4},
    {address:PUBLIC_V6,family:6}
  ]});
  const transport=fakeTransport(()=>response(html('Pinned Film')));

  const meta=await fetchVideoMetadata('https://example.com/watch?x=1',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });

  assert.equal(meta.title,'Pinned Film');
  assert.equal(meta.poster,'https://example.com/cover.jpg');
  assert.deepEqual(dns.calls,[
    {host:'example.com',options:{all:true,verbatim:true}}
  ]);
  assert.equal(transport.calls.length,1);
  const {options}=transport.calls[0];
  assert.equal(options.protocol,'https:');
  assert.equal(options.host,'example.com');
  assert.equal(options.hostname,'example.com');
  assert.equal(options.servername,'example.com');
  assert.equal(options.port,443);
  assert.equal(options.path,'/watch?x=1');
  assert.equal(options.method,'GET');
  assert.equal(options.agent,false);
  assert.equal(options.autoSelectFamily,true);
  assert.equal(options.rejectUnauthorized,true);
  assert.equal(options.headers.host,'example.com');
  assert.match(options.headers.accept,/text\/html/);

  // Both lookup shapes Node uses are answered from the pinned set.
  assert.deepEqual(
    await callLookup(options.lookup,'example.com',{all:true,hints:32}),
    [{address:PUBLIC_V4,family:4},{address:PUBLIC_V6,family:6}]);
  assert.deepEqual(
    await callLookup(options.lookup,'example.com',{all:true,family:4}),
    [{address:PUBLIC_V4,family:4}]);
  assert.deepEqual(
    await callLookup(options.lookup,'example.com',{}),
    {address:PUBLIC_V4,family:4});
  assert.deepEqual(
    await callLookup(options.lookup,'example.com',{family:6}),
    {address:PUBLIC_V6,family:6});
  await assert.rejects(
    callLookup(options.lookup,'other.example',{all:true}),
    error=>error.code==='ENOTFOUND');
});

test('DNS rebinding cannot swap a validated public answer for a private one',async()=>{
  // First resolution is public; any later resolution would be private.
  const dns=fakeLookup((host,count)=>count===1
    ? [{address:PUBLIC_V4,family:4}]
    : [{address:'127.0.0.1',family:4},{address:'::1',family:6}]);
  const transport=fakeTransport(async(options,count,call)=>{
    // Simulate Node resolving at connect time through options.lookup.
    call.connected=await callLookup(
      options.lookup,options.hostname,{all:true,hints:32});
    call.connectedSingle=await callLookup(options.lookup,options.hostname,{});
    return response(html('Rebinding Film'));
  });

  const meta=await fetchVideoMetadata('https://rebind.example/watch',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });

  assert.equal(meta.title,'Rebinding Film');
  assert.equal(dns.calls.length,1,'host must be resolved exactly once');
  assert.deepEqual(transport.calls[0].connected,
    [{address:PUBLIC_V4,family:4}]);
  assert.deepEqual(transport.calls[0].connectedSingle,
    {address:PUBLIC_V4,family:4});
  assert.equal(transport.calls[0].options.servername,'rebind.example');
});

test('private, reserved, and special-purpose literal addresses are blocked',async()=>{
  const blocked=[
    // IPv4
    '0.0.0.0','0.255.255.255','10.0.0.1','100.64.0.1','100.127.255.255',
    '127.0.0.1','127.255.255.255','169.254.169.254','172.16.0.1',
    '172.31.255.255','192.0.0.1','192.0.0.170','192.0.2.1','192.31.196.1',
    '192.52.193.1','192.88.99.1','192.168.1.1','192.175.48.1',
    '198.18.0.1','198.19.255.255','198.51.100.1','203.0.113.1',
    '224.0.0.1','239.255.255.255','240.0.0.1','255.255.255.255',
    // IPv6
    '::','::1','::127.0.0.1','::ffff:127.0.0.1','::ffff:10.0.0.1',
    '::ffff:7f00:1','::ffff:0:127.0.0.1','64:ff9b::127.0.0.1',
    '64:ff9b::a9fe:a9fe','64:ff9b:1::1','100::1','2001::1','2001:2::1',
    '2001:db8::1','2001:20::1','2002:7f00:1::1','2002:0a00:1::1',
    '2620:4f:8000::1','3fff::1','3fff:fff::1','5f00::1','fc00::1',
    'fd00::1','fe80::1','febf::1','fec0::1','ff02::1'
  ];
  const dns=fakeLookup(()=>{ throw new Error('lookup must not run'); });
  const transport=fakeTransport(()=>{ throw new Error('request must not run'); });
  for (const address of blocked) {
    const url=address.includes(':')
      ? `https://[${address}]/watch` : `https://${address}/watch`;
    await assert.rejects(
      fetchVideoMetadata(url,{
        lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
      }),/cannot be read automatically/,address);
    assert.equal(isPublicAddress(address),false,address);
  }
  assert.equal(dns.calls.length,0);
  assert.equal(transport.calls.length,0);
  assert.equal(isPublicAddress('fe80::1%eth0'),false);
  assert.equal(isPublicAddress('not-an-address'),false);

  // Obfuscated IPv4 spellings are normalised by the URL parser, then blocked.
  for (const url of [
    'https://0x7f000001/watch','https://2130706433/watch',
    'https://0177.0.0.1/watch','https://127.1/watch',
    'https://[0:0:0:0:0:ffff:127.0.0.1]/watch',
    'https://[fe80::1%25eth0]/watch'
  ]) {
    await assert.rejects(
      fetchVideoMetadata(url,{
        lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
      }),/cannot be read automatically|valid video link/,url);
  }
  assert.equal(transport.calls.length,0);
});

test('public boundary addresses are not over-blocked',async()=>{
  const allowed=[
    '11.0.0.1','100.63.255.254','100.128.0.1','172.15.255.254',
    '172.32.0.1','192.0.1.1','198.17.255.254','198.20.0.1',
    '223.255.255.254',PUBLIC_V6,'2001:4860:4860::8888','2001:200::1',
    '::ffff:8.8.8.8','64:ff9b::8.8.8.8','2002:808:808::1'
  ];
  for (const address of allowed) {
    assert.equal(isPublicAddress(address),true,address);
    const dns=fakeLookup(()=>{ throw new Error('lookup must not run'); });
    const transport=fakeTransport(()=>response(html('Boundary Film')));
    const url=address.includes(':')
      ? `https://[${address}]/watch` : `https://${address}/watch`;
    const meta=await fetchVideoMetadata(url,{
      lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
    });
    assert.equal(meta.title,'Boundary Film',address);
    assert.equal(dns.calls.length,0,address);
    assert.equal(transport.calls.length,1,address);
    // IP literals get no SNI; certificate identity comes from host.
    assert.equal(transport.calls[0].options.servername,undefined,address);
    assert.equal(
      transport.calls[0].options.host,
      transport.calls[0].options.hostname,address);
  }
});

test('DNS answers containing any non-public address are blocked',async()=>{
  for (const answer of [
    [{address:PUBLIC_V4,family:4},{address:'10.0.0.5',family:4}],
    [{address:PUBLIC_V6,family:6},{address:'::ffff:127.0.0.1',family:6}],
    [{address:PUBLIC_V4,family:6}], // family/address mismatch
    []
  ]) {
    const dns=fakeLookup({'example.com':answer});
    const transport=fakeTransport(()=>response(html()));
    await assert.rejects(
      fetchVideoMetadata('https://example.com/watch',{
        lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
      }),/cannot be read automatically/);
    assert.equal(transport.calls.length,0);
  }
});

test('non-HTTPS, credentialed, and local names never resolve or connect',async()=>{
  const dns=fakeLookup(()=>[{address:PUBLIC_V4,family:4}]);
  const transport=fakeTransport(()=>response(html()));
  for (const url of [
    'http://example.com/watch',
    'https://user:pass@example.com/watch',
    'https://localhost/watch',
    'https://foo.localhost/watch',
    'https://printer.local/watch',
    'https://db.internal/watch',
    'https://host.home.arpa/watch',
    'https://example.com:0/watch'
  ]) {
    await assert.rejects(
      fetchVideoMetadata(url,{
        lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
      }),/cannot be read automatically|need to start with https/,url);
  }
  assert.equal(dns.calls.length,0);
  assert.equal(transport.calls.length,0);
});

test('redirects to private, downgraded, or rebound targets are blocked',async()=>{
  const cases=[
    {location:'https://127.0.0.1/admin',answers:{'example.com':[{address:PUBLIC_V4,family:4}]}},
    {location:'https://[::ffff:169.254.169.254]/latest',answers:{'example.com':[{address:PUBLIC_V4,family:4}]}},
    {location:'https://internal.example/admin',answers:{
      'example.com':[{address:PUBLIC_V4,family:4}],
      'internal.example':[{address:'192.168.1.1',family:4}]
    }},
    {location:'http://example.com/watch',answers:{'example.com':[{address:PUBLIC_V4,family:4}]}},
    {location:'https://user:pass@example.com/watch',answers:{'example.com':[{address:PUBLIC_V4,family:4}]}}
  ];
  for (const {location,answers} of cases) {
    const dns=fakeLookup(answers);
    const transport=fakeTransport(()=>response('',{
      status:302,headers:{location}
    }));
    await assert.rejects(
      fetchVideoMetadata('https://example.com/watch',{
        lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
      }),/cannot be read automatically|need to start with https/,location);
    assert.equal(transport.calls.length,1,location);
  }

  // Same-host redirect is re-resolved and revalidated before connecting.
  const dns=fakeLookup((host,count)=>count===1
    ? [{address:PUBLIC_V4,family:4}] : [{address:'127.0.0.1',family:4}]);
  const transport=fakeTransport(()=>response('',{
    status:302,headers:{location:'/next'}
  }));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
    }),/cannot be read automatically/);
  assert.equal(dns.calls.length,2);
  assert.equal(transport.calls.length,1);
});

test('public redirects are followed with fresh pinning per hop, capped at five',async()=>{
  const dns=fakeLookup({
    'example.com':[{address:PUBLIC_V4,family:4}],
    'cdn.example':[{address:PUBLIC_V6,family:6}]
  });
  const transport=fakeTransport((options,count)=>count===1
    ? response('',{status:301,headers:{location:'https://cdn.example/final'}})
    : response(html('Redirected Film')));
  const meta=await fetchVideoMetadata('https://example.com/watch',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });
  assert.equal(meta.title,'Redirected Film');
  assert.equal(meta.source,'https://cdn.example/final');
  assert.deepEqual(dns.calls.map(call=>call.host),['example.com','cdn.example']);
  assert.equal(transport.calls[1].options.servername,'cdn.example');
  assert.equal(transport.calls[1].options.headers.host,'cdn.example');
  assert.deepEqual(
    await callLookup(transport.calls[1].options.lookup,'cdn.example',{all:true}),
    [{address:PUBLIC_V6,family:6}]);

  const loopDns=publicLookup('example.com');
  const loopTransport=fakeTransport(()=>response('',{
    status:302,headers:{location:'/next'}
  }));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:loopDns.lookupImpl,requestImpl:loopTransport.requestImpl
    }),/redirected too many times/);
  assert.equal(loopTransport.calls.length,6); // Initial request + 5 redirects.
});

test('YouTube oEmbed uses the pinned transport',async()=>{
  const dns=fakeLookup({
    'youtube.com':[{address:PUBLIC_V4,family:4}],
    'www.youtube.com':[{address:PUBLIC_V4,family:4}]
  });
  const transport=fakeTransport(()=>response(JSON.stringify({
    title:'YouTube Film',
    author_name:'Example Studio',
    thumbnail_url:'https://i.ytimg.com/vi/abc/hqdefault.jpg'
  }),{headers:{'content-type':'application/json'}}));

  const meta=await fetchVideoMetadata('https://youtube.com/watch?v=abc',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });

  assert.equal(meta.title,'YouTube Film');
  assert.equal(meta.author,'Example Studio');
  assert.deepEqual(dns.calls.map(call=>call.host),
    ['youtube.com','www.youtube.com']);
  assert.equal(transport.calls.length,1);
  assert.equal(transport.calls[0].options.hostname,'www.youtube.com');
  assert.equal(transport.calls[0].options.servername,'www.youtube.com');
  assert.match(transport.calls[0].options.path,/^\/oembed\?format=json&url=/);
  assert.equal(transport.calls[0].options.headers.accept,'application/json');
});

test('Vimeo oEmbed failure falls back to the originally pinned page target',async()=>{
  const dns=publicLookup('vimeo.com');
  const transport=fakeTransport((options,count)=>count===1
    ? response('nope',{status:500})
    : response(html('Vimeo Page Film')));

  const meta=await fetchVideoMetadata('https://vimeo.com/123',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });

  assert.equal(meta.title,'Vimeo Page Film');
  assert.equal(transport.calls.length,2);
  assert.match(transport.calls[0].options.path,/^\/api\/oembed\.json/);
  assert.equal(transport.calls[1].options.path,'/123');
  // Initial page resolution + oEmbed resolution; fallback reuses the first.
  assert.deepEqual(dns.calls.map(call=>call.host),['vimeo.com','vimeo.com']);
});

test('direct video links use the filename without connecting',async()=>{
  const dns=publicLookup('example.com');
  const transport=fakeTransport(()=>response(html()));
  const meta=await fetchVideoMetadata('https://example.com/media/my-film.mp4',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });
  assert.equal(meta.title,'My Film');
  assert.equal(transport.calls.length,0);
});

test('trailing-dot hosts and nonstandard ports keep hostname identity',async()=>{
  const dns=publicLookup('example.com');
  const transport=fakeTransport(()=>response(html('Port Film')));
  const meta=await fetchVideoMetadata('https://example.com.:8443/watch',{
    lookupImpl:dns.lookupImpl,requestImpl:transport.requestImpl
  });
  assert.equal(meta.title,'Port Film');
  assert.deepEqual(dns.calls.map(call=>call.host),['example.com']);
  const {options}=transport.calls[0];
  assert.equal(options.hostname,'example.com');
  assert.equal(options.servername,'example.com');
  assert.equal(options.port,8443);
  assert.equal(options.headers.host,'example.com:8443');
});

test('timeout, size cap, gzip decoding, and transport errors are handled',async()=>{
  const dns=publicLookup('example.com');

  const hanging=fakeTransport(()=>null);
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:hanging.requestImpl,timeoutMs:25
    }),/did not return metadata/);
  assert.ok(hanging.requests[0].destroyedWith instanceof Error);

  const oversized=fakeTransport(()=>response(Buffer.alloc(1_500_001,97)));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:oversized.requestImpl
    }),/too large/);

  const declared=fakeTransport(()=>response(html(),{
    headers:{'content-length':'1500001'}
  }));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:declared.requestImpl
    }),/too large/);

  const gzipped=fakeTransport(()=>response(gzipSync(html('Gzip Film')),{
    headers:{'content-encoding':'gzip'}
  }));
  const meta=await fetchVideoMetadata('https://example.com/watch',{
    lookupImpl:dns.lookupImpl,requestImpl:gzipped.requestImpl
  });
  assert.equal(meta.title,'Gzip Film');

  // The cap applies after decoding, so a gzip bomb is still rejected.
  const bomb=fakeTransport(()=>response(gzipSync(Buffer.alloc(1_500_001,97)),{
    headers:{'content-encoding':'gzip'}
  }));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:bomb.requestImpl
    }),/too large/);

  // A body that stalls mid-stream hits the same per-hop deadline.
  const stalledBody=new Readable({read(){}});
  stalledBody.statusCode=200;
  stalledBody.headers={};
  const stalled=fakeTransport(()=>stalledBody);
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:stalled.requestImpl,timeoutMs:25
    }),/did not return metadata/);
  assert.equal(stalledBody.destroyed,true);

  const failing=fakeTransport(()=>{ throw new Error('socket exploded'); });
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:dns.lookupImpl,requestImpl:failing.requestImpl
    }),/did not return metadata/);
});

test('a hanging DNS lookup times out before connecting',async()=>{
  const transport=fakeTransport(()=>response(html()));
  await assert.rejects(
    fetchVideoMetadata('https://example.com/watch',{
      lookupImpl:()=>new Promise(()=>{}),
      requestImpl:transport.requestImpl,
      timeoutMs:25
    }),/cannot be read automatically/);
  assert.equal(transport.calls.length,0);
});
