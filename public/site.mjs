import {designCSS} from '/design.mjs';
import {showFilm,hideFilm,isOpen,setNavHandler} from './viewer.mjs';
import {validate} from './media.mjs';

const $=s=>document.querySelector(s);
const deck=$('#deck'), grid=$('#archive'), bio=$('#bio'), bioScroll=$('.about-scroll'), rail=$('#sequenceRail');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const tall=matchMedia('(max-aspect-ratio: 3/4)');
const preview=window.parent!==window && new URLSearchParams(location.search).has('preview');
let panels=[], buttons=new Map(), projects=[], current=0, leaving=-1, moving=0, timer;
let wheel, queuedWheel=0, gesture, jumpPanels=[];
// The editor's IDs stay stable for drafts, published content and old bookmarks.
// Only the public URL changes. Reserve existing short links before allocating new ones.
function nameLinks(projects) {
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const reserved=new Set(['title','bio','film']);
  const used=new Set([...reserved,...projects.map(p=>p.id)]);
  // Resolve duplicate names in a fixed order even when the editor rearranges cards.
  for (const p of [...projects].sort((a,b)=>a.id.localeCompare(b.id,'en'))) {
    if (p.slug && !used.has(p.slug)) { used.add(p.slug); continue; }
    p.slug=p.id;
    if (!uuid.test(p.id) && !reserved.has(p.id)) continue;
    const base=p.title.normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase()
      .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'') || 'project';
    p.slug=base;
    for (let n=2;used.has(p.slug);n++) p.slug=base+'-'+n;
    used.add(p.slug);
  }
}
const displayTitle=title=>title.replace(/\s*×\s*/g,'×').replace(/\bDoordash\b/g,'DoorDash');
const tag=(name,cls,text)=>{
  const el=document.createElement(name);
  if (cls) el.className=cls;
  if (text) el.textContent=text;
  return el;
};
function card(p) {
  const home=p.place==='home';
  const button=tag('button',home?'panel feature below':'tile');
  button.type='button';
  button.dataset.id=p.id;
  button.dataset.slug=p.slug;
  button.setAttribute('aria-label','Watch '+displayTitle(p.title)+(p.agency?' '+p.agency:''));
  button.setAttribute('aria-haspopup','dialog');
  button.addEventListener('click',()=>{
    if (moving || isOpen()) return;
    history.pushState({...history.state,film:p.id,scroll:scrollY},'',location.pathname+'#film/'+p.slug);
    sync();
  });
  const img=tag('img','card-media');
  img.alt=''; // The button name/caption already names the project; avoid duplicate announcements.
  img.decoding='async';
  img.dataset.src=p.poster;
  img.style.objectPosition=p.focus+'% 50%';
  if (home) {
    button.inert=true;
    button.append(img);
    if (p.loop || p.loopPhone) {
      const video=tag('video','card-media');
      video.muted=video.defaultMuted=video.playsInline=video.loop=true;
      video.setAttribute('aria-hidden','true');
      video.preload='none';
      video.dataset.wide=p.loop;
      video.dataset.tall=p.loopPhone || '';
      video.dataset.focus=img.style.objectPosition;
      video.addEventListener('error',()=>{video.hidden=true;});
      video.addEventListener('playing',()=>preloadNext(video));
      button.append(video);
    }
    const label=tag('span','caption');
    label.append(tag('span','project-name',displayTitle(p.title)));
    if (p.agency) label.append(tag('span','agency',p.agency));
    button.append(tag('span','shade'),label);
    if (p.title.length>32 || p.agency.length>50) {
      const fit=()=>{
        if (!label.clientHeight) return;
        for (const row of label.children) row.style.removeProperty('font-size');
        while (label.scrollHeight>label.clientHeight+1) {
          if (parseFloat(getComputedStyle(label.firstChild).fontSize)<15) break;
          for (const row of label.children) row.style.fontSize=Math.max(12,parseFloat(getComputedStyle(row).fontSize)*.9)+'px';
        }
      };
      new ResizeObserver(fit).observe(label);
      document.fonts.ready.then(fit);
    }
    deck.insertBefore(button,bio);
  } else {
    const frame=tag('span','tile-frame');
    img.loading='lazy';
    frame.append(img);
    button.append(frame,tag('strong','',displayTitle(p.title)));
    if (p.agency) { const credit=tag('span','tile-agency',p.agency); button.append(credit); }
    button.removeAttribute('aria-label');
    $('.grid').append(button);
  }
  buttons.set(p.id,button);
}
function loadCover(panel,priority='low') {
  const img=panel?.querySelector('img.card-media');
  if (!img) return;
  img.fetchPriority=priority;
  if (!img.dataset.src) return;
  img.src=img.dataset.src;
  delete img.dataset.src;
}
function videoSource(video) {
  return (tall.matches && video.dataset.tall) || video.dataset.wide;
}
function prepareVideo(panel) {
  const video=panel?.querySelector('video');
  if (!video) return null;
  const src=videoSource(video);
  if (!src) { video.hidden=true; return null; }
  video.preload='auto';
  if (video.getAttribute('src')!==src) {
    video.pause();
    video.src=src;
    video.load();
  }
  return video;
}
function canPreload() {
  return !document.hidden && !isOpen() && !deck.hidden && !reduced.matches && !/** @type {{connection?:{saveData?:boolean}}} */ (navigator).connection?.saveData;
}
function preloadPanel(panel) {
  if (!panel || !canPreload()) return;
  loadCover(panel,'high');
  const img=panel.querySelector('img.card-media');
  const start=()=>{
    const index=panels.indexOf(panel);
    if (!canPreload()) return;
    if (index===leaving) prepareVideo(panel)?.play().catch(()=>{});
    else if (index===current+1) prepareVideo(panel)?.pause();
  };
  // The cover wins the connection first, so a slow card is never black while its film preloads.
  if (!img || (img.complete && img.naturalWidth)) start();
  else {
    img.addEventListener('load',start,{once:true});
    img.addEventListener('error',start,{once:true});
  }
}
function preloadNext(fromVideo) {
  if (!canPreload()) return;
  const index=panels.findIndex(panel=>panel.contains(fromVideo));
  if (index!==current) return;
  preloadPanel(panels[index+1]);
}
function media() {
  const pauseAll=document.hidden || isOpen() || deck.hidden || reduced.matches || /** @type {{connection?:{saveData?:boolean}}} */ (navigator).connection?.saveData;
  loadCover(panels[current],'high');
  loadCover(panels[current+1]);
  loadCover(panels[current-1]);
  for (const [i,panel] of panels.entries()) {
    const video=panel.querySelector('video');
    if (!video) continue;
    const src=videoSource(video);
    video.style.objectPosition='50% 50%';
    if (video.hasAttribute('src') && video.getAttribute('src')!==src) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    if (!src) { video.hidden=true; continue; }
    if (!pauseAll && (i===current || i===leaving)) {
      prepareVideo(panel);
      video.hidden=false;
      if (video.paused) video.play().catch(()=>{ if (video.paused) video.hidden=true; });
      else if (i===current) preloadNext(video);
    } else {
      video.pause();
      if (reduced.matches) video.hidden=true;
      if (video.src && Math.abs(i-current)>1) {
        video.removeAttribute('src');
        video.load();
      }
    }
  }
  // Start the first film behind the title so the first slide is already moving.
  if (!pauseAll && current===0) preloadPanel(panels[1]);
}
function finish() {
  clearTimeout(timer);
  moving=0;
  queuedWheel=0;
  for (const panel of panels) panel.classList.remove('moving');
  for (const i of jumpPanels) panels[i].classList.toggle('below',i>current);
  jumpPanels=[];
}
function settled() {
  const step=queuedWheel;
  finish();
  if (step) go(step);
  else {
    // The outgoing card is fully out of view now, so it can finally pause.
    leaving=-1;
    media();
  }
}
function move(to,animate=true,keyboard=false) {
  const target=Math.max(0,Math.min(to,panels.length-1));
  if (animate && (target===current || moving || isOpen() || deck.hidden)) return;
  finish();
  const old=current;
  current=target;
  const transition=animate && !reduced.matches;
  leaving=transition ? old : -1;
  if (transition) {
    moving=Math.sign(target-old);
    // Only the top sheet travels. On a jump, intermediate sheets stay below
    // until it lands, so the current frame slides straight to the target.
    panels[Math.max(old,target)].classList.add('moving');
    jumpPanels=panels.map((_,i)=>i).filter(i=>i>Math.min(old,target) && i<Math.max(old,target));
    timer=setTimeout(settled,870);
  }
  if (target===panels.length-1 && old!==target) bioScroll.scrollTop=0;
  for (const [i,panel] of panels.entries()) {
    panel.classList.toggle('below',jumpPanels.includes(i) || i>target);
    panel.inert=i!==target;
  }
  const panel=panels[target];
  // Keep keyboard focus on the panel that is now current instead of dropping it to <body>.
  if (keyboard) (panel.matches('button')||panel.id==='bio'?panel:panel.querySelector('.cover-button'))?.focus({preventScroll:true});
  if (animate) {
    const slide=panel.dataset.id || panel.id;
    history.replaceState({slide},'',slide==='title'?'/':'/#'+(panel.dataset.slug || slide));
    $('#announcement').textContent=panel.querySelector('.project-name')?.textContent || (target?'About Jimmy Sudekum':'Jimmy Sudekum, Editor');
  }
  $('meta[name="theme-color"]').content=target?'#0b0b0b':'#f3ede2';
  updateRail();
  media();
}
function go(step,keyboard=false) { move(current+step,true,keyboard); }
function updateRail() {
  rail.classList.toggle('visible',!deck.hidden && !isOpen() && panels.length>0 && current>0);
  // Android tints its bottom gesture bar from theme-color; match the panel
  // so dark projects/About do not sit above a cream strip.
  const paper=!grid.hidden || (current===0 && !isOpen());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',paper?'#f3ede2':'#0b0b0b');
  document.documentElement.style.background=paper?'#f3ede2':'#0b0b0b';
  for (const [i,button] of [...rail.children].entries()) {
    if (i===current) button.setAttribute('aria-current','true');
    else button.removeAttribute('aria-current');
  }
}
function buildRail() {
  rail.replaceChildren(...panels.map((panel,i)=>{
    const button=tag('button');
    button.type='button';
    const label=panel.querySelector('.project-name')?.textContent || (panel.id==='bio'?'About':'Title');
    button.setAttribute('aria-label','Go to '+label);
    button.append(tag('span'));
    button.onclick=()=>move(i,true);
    return button;
  }));
  rail.hidden=false;
  updateRail();
}
for (const link of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.logo-link'))) link.addEventListener('click',event=>{
  const project=projects.find(p=>p.slug===link.dataset.filmSlug);
  if (!project || isOpen()) return; // No matching film: follow the /work link.
  event.preventDefault();
  history.pushState({...history.state,film:project.id,scroll:scrollY},'',location.pathname+'#film/'+project.slug);
  sync();
});
new MutationObserver(updateRail).observe($('#viewer'),{attributes:true,attributeFilter:['open']});

function sync() {
  const state=history.state || {};
  const inGrid=location.pathname.startsWith('/more-work');
  const changed=grid.hidden===inGrid;
  grid.hidden=!inGrid;
  deck.hidden=inGrid;
  updateRail();
  if (inGrid) for (const img of grid.querySelectorAll('img[data-src]')) {
    img.src=img.dataset.src;
    delete img.dataset.src;
  }
  document.title=inGrid?'More Work | Jimmy Sudekum, Video Editor':(/** @type {{__seoTitle?:string}} */ (window).__seoTitle || 'Jimmy Sudekum | Video Editor');
  if (!state.film) hideFilm();
  if (!inGrid) {
    const index=panels.findIndex(el=>(el.dataset.id||el.id)===state.slide);
    if (changed || index!==current) move(Math.max(0,index),false);
  } else {
    $('meta[name="theme-color"]').content='#f3ede2';
    if (changed) window.scrollTo(0,state.scroll||0);
  }
  const project=projects.find(p=>p.id===state.film);
  if (project) showFilm(project,buttons.get(project.id));
  media();
}
function init(data) {
  let look=document.querySelector('#design');
  if (!look) document.head.append(look=Object.assign(document.createElement('style'),{id:'design'}));
  look.textContent=designCSS(data.style);
  projects=data.projects.filter(p=>p.place!=='hidden');
  setNavHandler((dir,id)=>{
    const ordered=[...projects.filter(p=>p.place!=='grid'),...projects.filter(p=>p.place==='grid')];
    const i=ordered.findIndex(p=>p.id===id);
    const next=ordered[(i+dir+ordered.length)%ordered.length];
    if (next) location.hash='film/'+next.slug;
  });
  nameLinks(projects);
  $('.grid').replaceChildren();
  for (const p of projects) card(p);
  panels=Array.from(deck.querySelectorAll('.panel'));
  $('.copy h2').textContent=data.headline;
  /** @type {{__seoTitle?:string}} */ (window).__seoTitle=data.seo?.title;
  $('.copy p').replaceChildren(...String(data.bio || '').split(/\n\s*\n/).flatMap((part,i)=>i?[document.createElement('br'),document.createElement('br'),part]:[part]));
  $('.email').hidden=!data.email;
  $('.email').textContent=data.email;
  $('.email').href='mailto:'+data.email;
  $('.more').hidden=!projects.some(p=>p.place==='grid');
  if ($('.more').hidden) $('.grid').append(tag('p','','No projects here yet.'));
  history.scrollRestoration='manual';
  buildRail();
  readLink();
}
function readLink() {
  let hash=location.hash.slice(1);
  try { hash=decodeURIComponent(hash); } catch { /* Ignore malformed escapes. */ }
  const film=hash.startsWith('film/');
  const key=film?hash.slice(5):hash;
  const project=projects.find(p=>p.slug===key || p.id===key);
  if (project && key!=='bio' && key!=='title') {
    const grid=project.place==='grid';
    const slide=grid?'bio':project.id;
    const back=grid?'/more-work':'/#'+project.slug;
    if (!film && !grid) history.replaceState({slide},'',back);
    else {
      const url=(grid?'/more-work':'/')+'#film/'+project.slug;
      // A pasted film link needs one history entry underneath for Back and Escape.
      if (history.state?.film===project.id) history.replaceState({...history.state,slide},'',url);
      else {
        history.replaceState({slide},'',back);
        history.pushState({slide,film:project.id},'',url);
      }
    }
  } else if (!history.state?.slide) history.replaceState({slide:hash==='bio'?'bio':'title'},'');
  sync();
}

$('.cover-button').onclick=()=>go(1);
// Editor. is a hover-only easter egg: directly over the word, the cursor
// scrubs it like a timeline playhead.
const editorLetters=/** @type {HTMLElement[]} */ ([...document.querySelectorAll('.role>span>span')]);
const editorRole=document.querySelector('.role');
let editorFrame;
function resetEditor() {
  cancelAnimationFrame(editorFrame);
  for (const letter of editorLetters) {
    letter.style.removeProperty('--editor-weight');
    letter.style.removeProperty('--editor-width');
  }
}
$('#title').addEventListener('pointermove',event=>{
  if (reduced.matches || event.pointerType==='touch') return;
  const bounds=editorRole.getBoundingClientRect();
  if (event.clientX<bounds.left || event.clientX>bounds.right || event.clientY<bounds.top || event.clientY>bounds.bottom) {
    resetEditor();
    return;
  }
  cancelAnimationFrame(editorFrame);
  editorFrame=requestAnimationFrame(()=>{
    const role=editorRole.getBoundingClientRect();
    const progress=Math.min(1,Math.max(0,(event.clientX-role.left)/role.width));
    for (const letter of editorLetters) {
      const box=letter.getBoundingClientRect();
      const center=(box.left+box.width/2-role.left)/role.width;
      const raw=Math.min(1,Math.max(0,(progress-center)*7+.5));
      const scrubbed=raw*raw*(3-2*raw);
      letter.style.setProperty('--editor-weight',String(Math.round(520+280*scrubbed)));
      letter.style.setProperty('--editor-width',(88+30*scrubbed).toFixed(1));
    }
  });
});
$('#title').addEventListener('pointerleave',resetEditor);
$('.more').onclick=event=>{
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  history.pushState({slide:'bio',fromDeck:true},'','/more-work');
  sync();
  $('.back').focus({preventScroll:true});
};
$('.back').onclick=event=>{
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  if (history.state?.fromDeck) history.back();
  else {
    history.replaceState({slide:'bio'},'','/#bio');
    sync();
  }
};
function canScrollBio(dir) {
  if (panels[current]!==bio) return false;
  return dir<0 ? bioScroll.scrollTop>1 : bioScroll.scrollTop+bioScroll.clientHeight<bioScroll.scrollHeight-1;
}
window.addEventListener('keydown',e=>{
  if (isOpen() || deck.hidden || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  const step=({ArrowRight:1,ArrowDown:1,PageDown:1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1})[e.key];
  if (step) {
    e.preventDefault();
    if (e.repeat) return;
    if (!['ArrowLeft','ArrowRight'].includes(e.key) && canScrollBio(step)) bioScroll.scrollBy(0,step*bioScroll.clientHeight*.68);
    else go(step,true);
  } else if (e.key==='Home'||e.key==='End') {
    e.preventDefault();
    move(e.key==='Home'?0:panels.length-1,true,true);
  } else if (e.key==='Enter' || e.key===' ') {
    if (!/** @type {Element} */ (e.target).closest('button,a')) {
      e.preventDefault();
      if (current===0) go(1,true);
      else if (panels[current].matches('button')) panels[current].click();
    }
  }
});
window.addEventListener('wheel',e=>{
  if (isOpen() || deck.hidden || e.ctrlKey || e.defaultPrevented) return;
  const mode=e.deltaMode;
  if (!e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
  const now=performance.now();
  const dir=Math.sign(e.deltaY);
  const size=Math.abs(e.deltaY)*(mode===1?16:mode===2?innerHeight:1);
  // Inertia fades, but a wheel can keep sending full ticks without a quiet gap.
  // Bound the lock to the last step, never to the last incoming wheel event.
  const held=wheel && wheel.used && !moving && now-wheel.usedAt>=500 &&
    (size>=24 && size>=wheel.peak*.75 || (size>=8 && size>wheel.last*1.6) || now-wheel.usedAt>=1400);
  if (!wheel || wheel.dir!==dir || now-wheel.time>160 || held) {
    wheel={dir,sum:0,peak:0,used:false};
  }
  wheel.time=now;
  wheel.last=size;
  wheel.peak=Math.max(wheel.peak,size);
  wheel.sum+=size;
  const native=canScrollBio(dir);
  if (!native) e.preventDefault();
  if (wheel.used || (!native && wheel.sum<16)) return;
  wheel.used=true;
  wheel.usedAt=now;
  if (native) return;
  // Keep a reversal during the slide. Its own trailing ticks mustn't skip a card.
  if (moving) queuedWheel=dir===moving?0:dir;
  else go(dir);
},{passive:false});
deck.addEventListener('touchstart',e=>{
  gesture=null;
  if (e.touches.length!==1 || isOpen() || moving) return;
  const t=e.touches[0];
  gesture={x:t.clientX,y:t.clientY,scroll:bioScroll.scrollTop,mayScroll:panels[current]===bio};
},{passive:true});
deck.addEventListener('touchmove',e=>{
  if (!gesture || e.touches.length!==1) { gesture=null; return; }
  const dy=gesture.y-e.touches[0].clientY;
  if (gesture.mayScroll && (canScrollBio(dy) || Math.abs(gesture.scroll-bioScroll.scrollTop)>1)) { gesture=null; return; }
  if (Math.abs(dy)>8 && e.cancelable) e.preventDefault();
},{passive:false});
deck.addEventListener('touchcancel',()=>{gesture=null;});
deck.addEventListener('touchend',e=>{
  if (!gesture) return;
  const t=e.changedTouches[0], dy=gesture.y-t.clientY, dx=gesture.x-t.clientX;
  gesture=null;
  if (Math.abs(dy)>Math.max(32,Math.abs(dx)*1.12)) {
    if (e.cancelable) e.preventDefault();
    go(Math.sign(dy));
  }
},{passive:false});
deck.addEventListener('transitionend',e=>{
  if (e.target.classList.contains('moving') && e.propertyName==='transform') settled();
});
addEventListener('popstate',readLink);
addEventListener('pageshow',media);
document.addEventListener('visibilitychange',media);
reduced.addEventListener('change',media);
tall.addEventListener('change',media);

if (preview) {
  const load=event=>{
    if (event.source!==parent || event.origin!==location.origin || validate(event.data?.draft)) return;
    removeEventListener('message',load);
    init(event.data.draft);
  };
  addEventListener('message',load);
  parent.postMessage({ready:true},location.origin);
} else {
  const data=JSON.parse($('#content').textContent);
  init({...data,email:atob(data.emailCode)});
}
