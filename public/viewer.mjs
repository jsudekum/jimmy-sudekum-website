import {source} from './media.mjs';
// Variable specifier: the vendored bundle has no types and checkJs would
// otherwise type-check the minified file itself. Runtime URL is unchanged.
const HLS_URL='./vendor/hls.light.min.mjs';

const viewer=/** @type {HTMLDialogElement} */ (document.querySelector('#viewer'));
const screen=/** @type {HTMLElement} */ (viewer.querySelector('.screen'));
const credits=viewer.querySelector('dl');
let hls, origin, active, gesture, closing, byKeyboard, lastKey=false, navHandler;
export const setNavHandler=fn=>{navHandler=fn;};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
// Only keyboard users get a focus box. Mouse and touch never do.
addEventListener('keydown',()=>{lastKey=true;},true);
addEventListener('pointerdown',()=>{lastKey=false;},true);
export const isOpen=()=>viewer.open && !closing;

function stop() {
  hls?.destroy();
  hls=null;
  const player=screen.querySelector('video');
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  screen.replaceChildren();
}
function dismiss() {
  if (isOpen()) history.back();
}
export function hideFilm() {
  if (!isOpen()) return;
  screen.querySelector('video')?.pause();
  active=null;
  viewer.classList.add('closing');
  closing=setTimeout(()=>{
    closing=null;
    stop();
    viewer.close();
    viewer.classList.remove('closing');
    origin?.focus({preventScroll:true});
  },reduced.matches?0:300);
}

async function play(project,media) {
  const player=/** @type {HTMLIFrameElement & HTMLVideoElement} */ (document.createElement(media.type==='embed'?'iframe':'video'));
  player.title=project.title;
  const failed=()=>{
    if (!player.isConnected) return;
    stop();
    const message=document.createElement('p');
    message.textContent='The film couldn’t load. ';
    const retry=document.createElement('a');
    retry.href=project.film;
    retry.target='_blank';
    retry.rel='noopener';
    retry.textContent='Open the video directly';
    message.append(retry);
    screen.append(message);
  };
  player.addEventListener('error',failed,{once:true});
  screen.replaceChildren(player);
  if (media.type==='embed') {
    if (media.url.includes('player.vimeo.com')) {
      const onMessage=event=>{
        if (event.origin!=='https://player.vimeo.com' || event.source!==player.contentWindow) return;
        let data=event.data;
        try { data=typeof data==='string'?JSON.parse(data):data; } catch { return; }
        if (data.event==='ready') player.contentWindow.postMessage(JSON.stringify({method:'addEventListener',value:'timeupdate'}),'https://player.vimeo.com');
        if (data.event==='timeupdate' && data.data?.duration && data.data.duration-data.data.seconds<0.35)
          player.contentWindow.postMessage(JSON.stringify({method:'pause'}),'https://player.vimeo.com');
      };
      addEventListener('message',onMessage);
      player.addEventListener('load',()=>player.contentWindow?.postMessage(JSON.stringify({method:'addEventListener',value:'ready'}),'https://player.vimeo.com'),{once:true});
    }
    player.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';
    player.allowFullscreen=true;
    player.referrerPolicy='strict-origin-when-cross-origin';
    player.src=media.url;
    // Leave keyboard focus in the dialog until the visitor interacts with the embed.
    viewer.focus({preventScroll:true});
    return;
  }
  player.controls=true;
  player.playsInline=true;
  player.poster=project.poster;
  player.autoplay=true;
  if (byKeyboard) player.focus({preventScroll:true});
  else viewer.focus({preventScroll:true});
  try {
    // Some Chromium builds claim native HLS but fail on separate audio renditions.
    // Prefer Media Source Extensions there. Safari handles HLS natively.
    if (media.type==='hls' && (window.MediaSource || !player.canPlayType('application/vnd.apple.mpegurl'))
        && !(/Apple/.test(navigator.vendor) && player.canPlayType('application/vnd.apple.mpegurl'))) {
      const {default:Hls}=/** @type {{default:{new(config?:{maxBufferLength?:number}):{on:Function,loadSource:Function,attachMedia:Function,destroy:Function},isSupported:()=>boolean,Events:{ERROR:string}}}} */ (await import(HLS_URL));
      if (!player.isConnected) return;
      if (!Hls.isSupported()) { player.src=media.url; player.play().catch(()=>{}); return; }
      hls=new Hls({maxBufferLength:30});
      hls.on(Hls.Events.ERROR,(_,event)=>{ if (event.fatal) failed(); });
      hls.loadSource(media.url);
      hls.attachMedia(player);
    } else player.src=media.url;
    // Native controls remain available when a device blocks automatic playback.
    player.play().catch(()=>{});
  } catch { failed(); }
}
export function showFilm(project,button) {
  if (isOpen() && active===project.id) return;
  clearTimeout(closing);
  closing=null;
  viewer.classList.remove('closing');
  byKeyboard=lastKey;
  stop();
  active=project.id;
  origin=button;
  const media=source(project.film);
  if (media.type==='hls') import(HLS_URL).catch(()=>{});
  // The project click is the user's activation; every embed (Vimeo, YouTube)
  // and direct video autoplays immediately, no intermediate play button.
  play(project,media);
  const heading=viewer.querySelector('h2');
  heading.textContent=project.title;
  heading.style.fontSize='';
  requestAnimationFrame(()=>{
    const style=getComputedStyle(heading);
    const box=heading.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    if (!box) return;
    heading.style.fontSize='100px';
    heading.style.whiteSpace='nowrap';
    const range=document.createRange();
    range.selectNodeContents(heading);
    const width=range.getBoundingClientRect().width;
    const fit=width ? 100*box/width : 100;
    heading.style.whiteSpace='';
    if (innerWidth<=700) {
      if (fit<26 && heading.textContent.includes('|')) {
        heading.style.whiteSpace='pre-line';
        heading.textContent=heading.textContent.replace(/\s*\|\s*/,'\n');
        heading.style.fontSize='30px';
      } else heading.style.fontSize=Math.max(26,Math.min(44,fit))+'px';
    }
    else heading.style.fontSize='';
  });
  credits.replaceChildren();
  const agency=project.agency && project.agency.toLowerCase()!==String(project.client||'').toLowerCase() ? project.agency : '';
  for (const [key,text] of [['Client',project.client],[project.agencyLabel || 'Agency',agency],[project.directorLabel || 'Director',project.director]]) {
    if (!text) continue;
    const line=document.createElement('div'), term=document.createElement('dt'), value=document.createElement('dd');
    term.textContent=key;
    value.textContent=text;
    line.append(term,' ',value);
    credits.append(line);
  }
  const about=/** @type {HTMLElement} */ (viewer.querySelector('.description'));
  about.textContent=project.description || '';
  about.hidden=!project.description;
  if (!viewer.open) viewer.showModal();
  viewer.focus({preventScroll:true});
  viewer.scrollTop=0;
}

viewer.querySelector('.prev-film').addEventListener('click',()=>navHandler?.(-1,active));
viewer.querySelector('.next-film').addEventListener('click',()=>navHandler?.(1,active));
viewer.addEventListener('keydown',event=>{
  if (event.key==='ArrowLeft') navHandler?.(-1,active);
  if (event.key==='ArrowRight') navHandler?.(1,active);
});
viewer.addEventListener('cancel',event=>{event.preventDefault(); dismiss();});
viewer.addEventListener('click',event=>{
  if (!event.composedPath().some(el=>el===screen || ['description','prev-film','next-film'].includes(/** @type {Element} */ (el).className))) dismiss();
});
viewer.addEventListener('touchstart',/** @param {TouchEvent} e */ e=>{
  gesture=e.touches.length===1 && !/** @type {Element} */ (e.target).closest('video, iframe') ? e.touches[0] : null;
},{passive:true});
viewer.addEventListener('touchend',/** @param {TouchEvent} e */ e=>{
  if (!gesture) return;
  const end=e.changedTouches[0], dy=end.clientY-gesture.clientY, dx=end.clientX-gesture.clientX;
  if (Math.abs(dx)>65 && Math.abs(dx)>Math.abs(dy)*1.35) navHandler?.(dx<0?1:-1,active);
  else if (viewer.scrollTop===0 && dy>65 && dy>Math.abs(dx)*1.35) dismiss();
  gesture=null;
},{passive:true});
