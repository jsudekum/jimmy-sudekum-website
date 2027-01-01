// Authenticated DATA_DIR backup/restore.
// Format: ordinary ZIP (stored, no compression) so Jimmy can inspect it anywhere.
// Includes content.json + uploads only. Sessions, traffic data and traffic.key
// are deliberately excluded: restoring a backup must never restore credentials.
import {createHash, randomBytes} from 'node:crypto';
import {closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, openSync,
  readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, unlinkSync} from 'node:fs';
import {once} from 'node:events';
import {basename, join} from 'node:path';

const UPLOAD=/^[a-f0-9]{40}\.(?:jpg|png|webp|mp4|webm)$/;
const MAX_BACKUP=2*1024*1024*1024;
const MAX_FILE=512*1024*1024;
const MAX_ENTRIES=10000;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};

const crcTable=Array.from({length:256},(_,n)=>{
  let c=n;
  for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
  return c>>>0;
});
function crc32(buffer,crc=0xffffffff){
  for(const byte of buffer) crc=crcTable[(crc^byte)&0xff]^(crc>>>8);
  return crc>>>0;
}
async function inspect(path){
  const hash=createHash('sha256');
  let crc=0xffffffff,size=0;
  for await(const chunk of createReadStream(path)){
    hash.update(chunk); crc=crc32(chunk,crc); size+=chunk.length;
  }
  return {size,crc:(crc^0xffffffff)>>>0,sha256:hash.digest('hex')};
}
function inspectBuffer(buffer){
  return {size:buffer.length,crc:(crc32(buffer)^0xffffffff)>>>0,
    sha256:createHash('sha256').update(buffer).digest('hex')};
}
function dosTime(date=new Date()){
  const year=Math.max(1980,date.getFullYear());
  return {
    time:(date.getHours()<<11)|(date.getMinutes()<<5)|Math.floor(date.getSeconds()/2),
    date:((year-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate()
  };
}
async function write(res,chunk){
  if(!res.write(chunk)) await once(res,'drain');
}

export async function streamBackup({dataDir,state,res}){
  const uploadsDir=join(dataDir,'uploads');
  const names=existsSync(uploadsDir)
    ? readdirSync(uploadsDir).filter(name=>UPLOAD.test(name)&&statSync(join(uploadsDir,name)).isFile()).sort()
    : [];
  const content=Buffer.from(JSON.stringify(state,null,2));
  const files={};
  const entries=[];
  for(const name of names){
    const path=join(uploadsDir,name);
    const info=await inspect(path);
    files['uploads/'+name]=info;
    entries.push({name:'uploads/'+name,path,...info});
  }
  files['content.json']=inspectBuffer(content);
  const manifest=Buffer.from(JSON.stringify({
    format:'jimmy-sudekum-portfolio-backup',formatVersion:1,
    createdAt:new Date().toISOString(),stateVersion:state.version,files
  },null,2));
  entries.unshift({name:'content.json',buffer:content,...files['content.json']});
  entries.unshift({name:'manifest.json',buffer:manifest,...inspectBuffer(manifest)});

  const totalBytes=entries.reduce((sum,e)=>sum+30+Buffer.byteLength(e.name)+e.size,22)
    +entries.reduce((sum,e)=>sum+46+Buffer.byteLength(e.name),0);
  if(entries.length>65535||totalBytes>0xffffffff) fail(413,'Backup is too large for ZIP format.');
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  res.writeHead(200,{
    'Content-Type':'application/zip',
    'Content-Disposition':'attachment; filename="jimmy-sudekum-site-backup-'+stamp+'.zip"',
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
  });
  const central=[];
  let offset=0;
  const {time,date}=dosTime();
  for(const entry of entries){
    const name=Buffer.from(entry.name);
    const header=Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0); header.writeUInt16LE(20,4);
    header.writeUInt16LE(0x0800,6); // UTF-8 names
    header.writeUInt16LE(0,8); // stored
    header.writeUInt16LE(time,10); header.writeUInt16LE(date,12);
    header.writeUInt32LE(entry.crc,14);
    header.writeUInt32LE(entry.size,18); header.writeUInt32LE(entry.size,22);
    header.writeUInt16LE(name.length,26);
    await write(res,header); await write(res,name);
    if(entry.buffer) await write(res,entry.buffer);
    else for await(const chunk of createReadStream(entry.path)) await write(res,chunk);
    central.push({...entry,name,offset,time,date});
    offset+=30+name.length+entry.size;
    if(offset>0xffffffff) fail(413,'Backup is too large for ZIP format.');
  }
  const centralStart=offset;
  for(const entry of central){
    const header=Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50,0); header.writeUInt16LE(20,4); header.writeUInt16LE(20,6);
    header.writeUInt16LE(0x0800,8); header.writeUInt16LE(0,10);
    header.writeUInt16LE(entry.time,12); header.writeUInt16LE(entry.date,14);
    header.writeUInt32LE(entry.crc,16);
    header.writeUInt32LE(entry.size,20); header.writeUInt32LE(entry.size,24);
    header.writeUInt16LE(entry.name.length,28);
    header.writeUInt32LE(entry.offset,42);
    await write(res,header); await write(res,entry.name);
    offset+=46+entry.name.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(central.length,8); end.writeUInt16LE(central.length,10);
  end.writeUInt32LE(offset-centralStart,12); end.writeUInt32LE(centralStart,16);
  await write(res,end);
  res.end();
}

async function receive(req,path){
  const declared=Number(req.headers['content-length']);
  if(!declared||declared>MAX_BACKUP) fail(413,'Choose a backup file up to 2 GB.');
  const writer=createWriteStream(path,{flags:'wx',mode:0o600});
  let total=0,problem;
  writer.on('error',e=>problem=e);
  try{
    for await(const chunk of req){
      if((total+=chunk.length)>MAX_BACKUP) fail(413,'Backup file is too large.');
      if(problem) throw problem;
      if(!writer.write(chunk)) await once(writer,'drain');
    }
    if(problem) throw problem;
    writer.end(); await once(writer,'finish');
    if(total!==declared) fail(400,'Incomplete backup upload.');
  } finally { writer.destroy(); }
}
function readEntries(path){
  const size=statSync(path).size;
  const tailSize=Math.min(size,65557);
  const tail=Buffer.alloc(tailSize);
  const fd=createReadStream(path,{start:size-tailSize});
  return new Promise((resolve,reject)=>{
    const chunks=[];
    fd.on('data',c=>chunks.push(c)); fd.on('error',reject);
    fd.on('end',()=>{
      try{
        Buffer.concat(chunks).copy(tail);
        let eocd=-1;
        for(let i=tail.length-22;i>=0;i--) if(tail.readUInt32LE(i)===0x06054b50){eocd=i;break;}
        if(eocd<0) fail(400,'That is not a valid site backup ZIP.');
        const count=tail.readUInt16LE(eocd+10);
        const centralSize=tail.readUInt32LE(eocd+12);
        const centralOffset=tail.readUInt32LE(eocd+16);
        if(count>MAX_ENTRIES||centralOffset+centralSize>size) fail(400,'That backup is invalid or too large.');
        const central=Buffer.alloc(centralSize);
        const cfd=openSync(path,'r'); readSync(cfd,central,0,centralSize,centralOffset); closeSync(cfd);
        const entries=[]; let at=0;
        for(let i=0;i<count;i++){
          if(at+46>central.length||central.readUInt32LE(at)!==0x02014b50) fail(400,'That backup is damaged.');
          const method=central.readUInt16LE(at+10);
          const crc=central.readUInt32LE(at+16);
          const compressed=central.readUInt32LE(at+20);
          const uncompressed=central.readUInt32LE(at+24);
          const nameLength=central.readUInt16LE(at+28);
          const extraLength=central.readUInt16LE(at+30);
          const commentLength=central.readUInt16LE(at+32);
          const localOffset=central.readUInt32LE(at+42);
          const name=central.subarray(at+46,at+46+nameLength).toString('utf8');
          if(method!==0) fail(400,'Use an unmodified backup downloaded from this editor.');
          if(compressed!==uncompressed||uncompressed>MAX_FILE) fail(400,'That backup contains an invalid file.');
          if(name!=='manifest.json'&&name!=='content.json'&&!(name.startsWith('uploads/')&&UPLOAD.test(basename(name))&&name==='uploads/'+basename(name)))
            fail(400,'That backup contains an unexpected file: '+name);
          entries.push({name,crc,size:uncompressed,localOffset});
          at+=46+nameLength+extraLength+commentLength;
        }
        if(new Set(entries.map(e=>e.name)).size!==entries.length) fail(400,'That backup contains duplicate files.');
        resolve(entries);
      }catch(e){reject(e);}
    });
  });
}
async function extract(path,entry,destination){
  const fd=openSync(path,'r');
  try{
    const header=Buffer.alloc(30);
    if(readSync(fd,header,0,30,entry.localOffset)!==30||header.readUInt32LE(0)!==0x04034b50)
      fail(400,'That backup is damaged.');
    const nameLength=header.readUInt16LE(26),extraLength=header.readUInt16LE(28);
    const nameBuffer=Buffer.alloc(nameLength);
    readSync(fd,nameBuffer,0,nameLength,entry.localOffset+30);
    if(nameBuffer.toString('utf8')!==entry.name) fail(400,'That backup is damaged.');
    const start=entry.localOffset+30+nameLength+extraLength;
    const hash=createHash('sha256'); let crc=0xffffffff,size=0;
    const writer=createWriteStream(destination,{flags:'wx',mode:0o600});
    let problem; writer.on('error',e=>problem=e);
    try{
      for await(const chunk of entry.size?createReadStream(path,{start,end:start+entry.size-1}):[]){
        hash.update(chunk); crc=crc32(chunk,crc); size+=chunk.length;
        if(problem) throw problem;
        if(!writer.write(chunk)) await once(writer,'drain');
      }
      if(problem) throw problem;
      writer.end(); await once(writer,'finish');
    } finally { writer.destroy(); }
    const info={size,crc:(crc^0xffffffff)>>>0,sha256:hash.digest('hex')};
    if(size!==entry.size||info.crc!==entry.crc) fail(400,'That backup is damaged: '+entry.name);
    return info;
  } finally { closeSync(fd); }
}

export async function restoreBackup({dataDir,req}){
  const token=randomBytes(12).toString('hex');
  const incoming=join(dataDir,'.restore-'+token+'.zip');
  const staging=join(dataDir,'.restore-'+token);
  mkdirSync(staging,{recursive:true,mode:0o700});
  try{
    await receive(req,incoming);
    const entries=await readEntries(incoming);
    const byName=new Map(entries.map(e=>[e.name,e]));
    if(!byName.has('manifest.json')||!byName.has('content.json'))
      fail(400,'That ZIP is not a site backup from this editor.');
    const extracted=new Map();
    for(const entry of entries){
      const destination=join(staging,entry.name);
      mkdirSync(join(destination,'..'),{recursive:true,mode:0o700});
      extracted.set(entry.name,await extract(incoming,entry,destination));
    }
    let manifest,state;
    try{
      manifest=JSON.parse(readFileSync(join(staging,'manifest.json'),'utf8'));
      state=JSON.parse(readFileSync(join(staging,'content.json'),'utf8'));
    }catch{ fail(400,'That backup contains invalid site data.'); }
    if(manifest.format!=='jimmy-sudekum-portfolio-backup'||manifest.formatVersion!==1||!manifest.files)
      fail(400,'That ZIP is not a supported site backup.');
    for(const [name,info] of Object.entries(manifest.files)){
      const actual=extracted.get(name);
      if(!actual||actual.size!==info.size||actual.sha256!==info.sha256)
        fail(400,'Backup verification failed: '+name);
    }
    for(const name of extracted.keys())
      if(name!=='manifest.json'&&!manifest.files[name]) fail(400,'Backup verification failed: '+name);
    if(!state||typeof state!=='object'||!state.content) fail(400,'That backup contains invalid site data.');

    // Move validated uploads into place. Existing uploads are never deleted;
    // a name collision must contain identical bytes or restore stops.
    const uploadsDir=join(dataDir,'uploads');
    mkdirSync(uploadsDir,{recursive:true});
    for(const entry of entries.filter(e=>e.name.startsWith('uploads/'))){
      const target=join(uploadsDir,basename(entry.name));
      if(existsSync(target)){
        const existing=await inspect(target);
        if(existing.sha256!==manifest.files[entry.name].sha256)
          fail(409,'An uploaded file name already exists with different contents: '+basename(entry.name));
      } else renameSync(join(staging,entry.name),target);
    }
    return state.content;
  } finally {
    rmSync(staging,{recursive:true,force:true});
    if(existsSync(incoming)) unlinkSync(incoming);
  }
}
