import {source} from './media.mjs';
// Variable specifier: the vendored bundle has no types and checkJs would
// otherwise type-check the minified file itself. Runtime URL is unchanged.
const HLS_URL='./vendor/hls.light.min.mjs';

const viewer=/** @type {HTMLDialogElement} */ (document.querySelector('#viewer'));
const screen=/** @type {HTMLElement} */ (viewer.querySelector('.screen'));
const credits=viewer.querySelector('dl');
let hls, origin, active, gesture, closing, byKeyboard, lastKey=false;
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
    if (byKeyboard) origin?.focus({preventScroll:true});
    else /** @type {HTMLElement|null} */ (document.activeElement)?.blur();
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
  let playButton=null;
  if (media.type==='embed' && media.provider==='vimeo') {
    // The project click is the user's activation; create Vimeo's autoplay iframe now.
    play(project,media);
  } else {
    playButton=document.createElement('button');
    playButton.type='button';
    playButton.className='play';
    playButton.setAttribute('aria-label','Play '+project.title);
    playButton.innerHTML='<img alt=""><svg viewBox="0 0 50 56" aria-hidden="true"><path d="M6 7L44 28 6 49Z" stroke="currentColor" stroke-width="6" stroke-linejoin="round" fill="white" fill-opacity=".9"/></svg>';
    playButton.querySelector('img').src=project.poster;
    playButton.addEventListener('click',()=>play(project,media),{once:true});
    screen.append(playButton);
  }
  viewer.querySelector('h2').textContent=project.title;
  credits.replaceChildren();
  for (const [key,text] of [['Project',project.title],[project.agencyLabel || 'Agency',project.agency],[project.directorLabel || 'Director',project.director]]) {
    if (!text) continue;
    const line=document.createElement('div'), term=document.createElement('dt'), value=document.createElement('dd');
    term.textContent=key+':';
    value.textContent=text;
    line.append(term,' ',value);
    credits.append(line);
  }
  const about=/** @type {HTMLElement} */ (viewer.querySelector('.description'));
  about.textContent=project.description || '';
  about.hidden=!project.description;
  if (!viewer.open) viewer.showModal();
  (byKeyboard && playButton ? playButton : viewer).focus({preventScroll:true});
  viewer.scrollTop=0;
}

viewer.addEventListener('cancel',event=>{event.preventDefault(); dismiss();});
viewer.addEventListener('click',event=>{
  if (!event.composedPath().some(el=>el===screen || /** @type {Element} */ (el).className==='description')) dismiss();
});
viewer.addEventListener('touchstart',/** @param {TouchEvent} e */ e=>{
  gesture=e.touches.length===1 && !/** @type {Element} */ (e.target).closest('video, iframe') ? e.touches[0] : null;
},{passive:true});
viewer.addEventListener('touchend',/** @param {TouchEvent} e */ e=>{
  if (!gesture || viewer.scrollTop>0) return;
  const end=e.changedTouches[0], dy=end.clientY-gesture.clientY;
  if (dy>65 && dy>Math.abs(end.clientX-gesture.clientX)*1.35) dismiss();
  gesture=null;
},{passive:true});
