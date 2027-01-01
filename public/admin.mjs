import {validate, placements} from './media.mjs';
import {enrichContent} from './seo.mjs';

import {designPage} from '/design.mjs';
import {trafficPage} from './traffic-view.mjs';
const $=s=>document.querySelector(s);
const form=$('#project'), edit=$('#edit'), review=$('#review');
const field=name=>form.elements.namedItem(name);
const about={headline:$('#headline'),bio:$('#bioText'),email:$('#email')};
const seoFields={title:$('#seoTitle'),description:$('#seoDescription'),image:$('#seoImage'),specialties:$('#seoSpecialties'),linkedin:$('#seoLinkedin'),instagram:$('#seoInstagram'),vimeo:$('#seoVimeo'),youtube:$('#seoYoutube'),resume:$('#seoResume')};
const sessionKey='portfolio-draft';
let saved,draft,dirty=false,editing=null,uploading=false;
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if (text) node.textContent=text;
  if (cls) node.className=cls;
  return node;
}
function button(text,cls,click) {
  const btn=el('button',text,cls);
  btn.type='button';
  btn.onclick=click;
  return btn;
}
function error(message='') {
  $('#error').hidden=!message;
  $('#error').textContent=message;
  if (message) $('#error').scrollIntoView({block:'center'});
}
async function api(name,method='GET',body) {
  const file=body instanceof File;
  const response=await fetch('/api/'+name,{
    method,headers:{'X-Portfolio':'editor','Content-Type':file?'application/octet-stream':'application/json'},
    body:file?body:JSON.stringify(body)
  });
  const data=await response.json().catch(()=>({error:'The server did not accept that request.'}));
  if (!response.ok) {
    if (response.status===401) {
      $('#login').hidden=false;
      if (edit.open) edit.close();
      $('#login input').focus();
    }
    throw new Error(data.error);
  }
  return data;
}
function changed() {
  dirty=JSON.stringify(draft)!==JSON.stringify(saved.content);
  $('#publish').disabled=$('#discard').disabled=!dirty;
  $('#status').textContent=dirty?'Unpublished changes':'Published';
  try {
    if (dirty) sessionStorage.setItem(sessionKey,JSON.stringify({version:saved.version,content:draft}));
    else sessionStorage.removeItem(sessionKey);
  } catch { /* Private browsing may disable storage. The draft still works in memory. */ }
}
let refreshDesign;
function draw(focusId) {
  refreshDesign ||= designPage(()=>draft,changed);
  refreshDesign();
  const list=$('#groups');
  list.replaceChildren();
  for (const [place,label] of Object.entries(placements)) {
    const set=draft.projects.filter(p=>p.place===place);
    const section=el('section'), heading=el('h2',label);
    section.dataset.place=place;
    heading.append(el('small',String(set.length)));
    section.append(heading);
    if (!set.length) section.append(el('p',place==='hidden'?'Hidden projects stay in the editor.':'No projects here yet.','empty'));
    set.forEach((p,index)=>{
      const row=el('div','','row');
      row.dataset.id=p.id;
      const img=el('img');
      img.alt='';
      img.src=p.poster;
      img.loading='lazy';
      img.style.objectPosition=p.focus+'% center';
      const title=button(p.title,'name',()=>openProject(p));
      const choose=el('select');
      choose.setAttribute('aria-label','Show '+p.title+' in');
      for (const [value,text] of Object.entries(placements)) choose.add(new Option(text,value,false,value===place));
      choose.onchange=()=>{
        draft.projects.splice(draft.projects.indexOf(p),1);
        p.place=choose.value;
        draft.projects.push(p);
        draw(p.id);
      };
      row.append(img,title,choose);
      for (const [delta,icon,word] of [[-1,'↑','up'],[1,'↓','down']]) {
        const neighbor=set[index+delta];
        const arrow=button(icon,'direction',()=>{
          const a=draft.projects, i=a.indexOf(p),j=a.indexOf(neighbor);
          [a[i],a[j]]=[a[j],a[i]];
          draw(p.id);
        });
        arrow.disabled=!neighbor;
        arrow.setAttribute('aria-label','Move '+p.title+' '+word);
        row.append(arrow);
      }
      row.append(button('Edit','edit-link',()=>openProject(p)));
      section.append(row);
    });
    list.append(section);
  }
  if (focusId) document.querySelector('[data-id="'+focusId+'"] .name')?.focus();
  changed();
}
function paint(result,resume=false) {
  saved=result;
  draft=enrichContent(saved.content);
  if (resume) {
    try {
      const prior=JSON.parse(sessionStorage.getItem(sessionKey));
      if (prior?.version===saved.version) draft=enrichContent(prior.content);
    } catch { /* Preview is best-effort; publishing still validates on the server. */ }
  }
  for (const [key,input] of Object.entries(about)) input.value=draft[key];
  for (const [key,input] of Object.entries(seoFields)) input.value=draft.seo?.[key] || '';
  $('#login').hidden=true;
  $('#login').reset();
  $('#studio').hidden=$('nav').hidden=false;
  $('#logout').hidden=!saved.login;
  $('#restore').hidden=!saved.canRestore;
  error();
  draw();
}
async function load() {
  try { paint(await api('manage'),true); }
  catch (e) { if ($('#login').hidden) error(e.message); }
}
$('#login').onsubmit=async event=>{
  event.preventDefault();
  try {
    await api('login','POST',{password:$('#login input').value});
    await load();
  } catch (e) {error(e.message);}
};
for (const [key,input] of Object.entries(about)) {
  input.oninput=()=>{draft[key]=input.value; changed();};
}
for (const [key,input] of Object.entries(seoFields)) {
  input.oninput=()=>{draft.seo ||= {}; draft.seo[key]=input.value; changed();};
}
function crop() {
  const image=$('.framing img');
  const poster=field('poster').value.trim();
  const ok=/^(https:\/\/|\/(uploads|media)\/)/i.test(poster);
  $('.framing').hidden=!ok;
  if (ok && image.getAttribute('src')!==poster) image.src=poster;
  image.style.objectPosition=field('focus').value+'% center';
}
for (const [name,label,hint] of [
  ['film','Film link','Paste a YouTube, Vimeo or direct video link.'],
  ['poster','Cover image','Choose a landscape JPG, PNG or WebP.'],
  ['loop','Video loop link (optional)','Paste a direct .mp4 or .webm link, such as one from Cloudflare R2. Leave blank to use the cover image.'],
  ['loopPhone','Phone loop link (optional, 9:16)','A vertical .mp4 or .webm for tall screens. Leave blank to crop the main loop.']
]) {
  const text=el('label',label),input=el('input'),file=el('input'),line=el('div','','upload');
  text.htmlFor=input.id=input.name=name;
  input.required=name==='film' || name==='poster';
  input.placeholder=name==='poster'?'Paste a link or upload an image':'Paste a link';
  input.maxLength=2048;
  input.autocapitalize='none';
  input.spellcheck=false;
  file.type='file';
  file.hidden=true;
  file.dataset.upload=name;
  file.accept='image/jpeg,image/png,image/webp';
  const choose=button('Upload','',()=>file.click());
  file.onchange=async()=>{
    const selected=file.files?.[0];
    if (!selected || uploading) return;
    uploading=true;
    $('#feedback').textContent='Uploading '+selected.name+'…';
    form.querySelectorAll('button').forEach(btn=>btn.disabled=true);
    try {
      const {url}=await api('upload','POST',selected);
      input.value=url;
      crop();
      $('#feedback').textContent='';
    } catch (e) { $('#feedback').textContent=e.message; }
    finally {
      file.value='';
      form.querySelectorAll('button').forEach(btn=>btn.disabled=false);
      uploading=false;
    }
  };
  line.append(input);
  if (name==='poster') line.append(choose,file);
  $('#media').append(text,line,el('p',hint,'note'));
}
field('focus').oninput=crop;
field('poster').onchange=crop;
function openProject(p) {
  editing=p;
  $('#editTitle').textContent=p?'Edit project':'Add project';
  $('#remove').hidden=!p;
  $('#feedback').textContent='';
  form.reset();
  for (const [key,value] of Object.entries(p || {focus:50,role:'Editor',year:''})) {
    if (field(key)) field(key).value=value;
  }
  crop();
  edit.showModal();
  edit.scrollTop=0;
  field('title').focus();
}
// Fill the cover from the film's own thumbnail (YouTube and Vimeo).
async function thumbnail(replace) {
  const film=$('#film').value.trim(), poster=$('#poster');
  if (!film || (!replace && poster.value)) return;
  let found='';
  const yt=film.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts)\/)([\w-]{11})/);
  try {
    if (yt) {
      const base='https://i.ytimg.com/vi/'+yt[1]+'/';
      const big=new Image();
      big.src=base+'maxresdefault.jpg';
      await big.decode().catch(()=>{});
      found=big.naturalWidth>120?big.src:base+'hqdefault.jpg';
    } else if (film.includes('vimeo.com')) {
      const res=await fetch('https://vimeo.com/api/oembed.json?width=1920&url='+encodeURIComponent(film));
      found=(await res.json()).thumbnail_url || '';
    }
  } catch { /* Reported below. */ }
  if (film!==$('#film').value.trim()) return;
  if (found) { poster.value=found; poster.dispatchEvent(new Event('input',{bubbles:true})); crop(); }
  else $('#feedback').textContent='No thumbnail found for that link. Add a cover image instead.';
}
form.addEventListener('change',e=>{if(e.target.id==='film') thumbnail(false);});
const grab=el('button','Use film thumbnail');
grab.type='button';
grab.onclick=()=>thumbnail(true);
$('#poster').closest('div').append(grab);
$('#add').onclick=()=>openProject(null);
$('#cancel').onclick=()=>edit.close();
edit.oncancel=e=>{if(uploading) e.preventDefault();};
$('#remove').onclick=()=>{
  if (!confirm('Remove “'+editing.title+'” from the draft? The live site stays the same until you publish.')) return;
  draft.projects=draft.projects.filter(p=>p!==editing);
  edit.close();
  draw();
};
form.onsubmit=event=>{
  event.preventDefault();
  if (uploading) return;
  const p=Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,v.trim()]));
  p.id=editing?.id || crypto.randomUUID();
  p.focus=Number(p.focus); p.year=Number(p.year || 0);
  // Publish date and duration are generated metadata, not Editor fields.
  // Preserve existing values when a project is saved.
  p.uploadDate=editing?.uploadDate || ''; p.duration=editing?.duration || 0;
  const issue=validate({...saved.content,projects:[p]});
  if (issue) { $('#feedback').textContent=issue; return; }
  if (editing && p.place===editing.place) draft.projects[draft.projects.indexOf(editing)]=p;
  else {
    draft.projects=draft.projects.filter(item=>item!==editing);
    draft.projects.push(p);
  }
  edit.close();
  draw(p.id);
};
$('#discard').onclick=()=>{
  if (confirm('Discard all unpublished changes?')) paint(saved);
};
async function publish(restore=false) {
  if (restore && !confirm('Replace the live site and this draft with the previous published version?')) return;
  if (!restore) draft=enrichContent(draft);
  const issue=restore?'':validate(draft);
  if (issue) return error(issue);
  $('#studio').inert=$('nav').inert=true;
  $('#status').textContent='Publishing…';
  try {
    paint(await api('manage','PUT',{version:saved.version,content:draft,restore}));
    $('#status').textContent=restore?'Version restored':'Changes published';
  } catch (e) { error(e.message); changed(); }
  finally { $('#studio').inert=$('nav').inert=false; }
}
$('#publish').onclick=()=>publish();
$('#restore').onclick=()=>publish(true);
$('#logout').onclick=async()=>{
  if (dirty && !confirm('Discard the unpublished draft and sign out?')) return;
  try {
    await api('logout','POST',{});
    sessionStorage.removeItem(sessionKey);
    dirty=false;
    location.reload();
  } catch(e){error(e.message);}
};
$('#seoOpen').onclick=()=>{
  const page=$('#seoPage'), opening=page.hidden;
  page.hidden=!opening;
  page.classList.remove('off');
  for (const el of $('#studio').children)
    if (el!==page && el.tagName!=='FOOTER') el.classList.toggle('off',opening);
  const design=document.querySelector('.design');
  if (design) design.hidden=true;
  for (const btn of document.querySelectorAll('header nav button'))
    if (btn.textContent==='Projects' && btn!==$('#seoOpen')) btn.textContent='Design';
  $('#seoOpen').textContent=opening?'Projects':'SEO';
};
$('#preview').onclick=()=>{
  draft=enrichContent(draft);
  const issue=validate(draft);
  if (issue) return error(issue);
  $('iframe').src='/?preview';
  review.showModal();
};
addEventListener('message',event=>{
  if (review.open && event.origin===location.origin && event.source===$('iframe').contentWindow && event.data?.ready)
    event.source.postMessage({draft},location.origin);
});
$('#endPreview').onclick=()=>review.close();
review.onclose=()=>{$('iframe').src='about:blank';};
addEventListener('beforeunload',event=>{
  if (dirty || uploading) { event.preventDefault(); event.returnValue=true; }
});
trafficPage(api);
load();
