function media() {
  const pauseAll=document.hidden || isOpen() || deck.hidden || reduced.matches || navigator.connection?.saveData;
  for (const [i,panel] of panels.entries()) {
    const video=panel.querySelector('video');
    if (!video) continue;
    const vertical=tall.matches && video.dataset.tall;
    const src=vertical || video.dataset.wide;
    video.style.objectPosition=vertical?'50% 50%':video.dataset.focus;
    if (video.hasAttribute('src') && video.getAttribute('src')!==src) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    if (!src) { video.hidden=true; continue; }
    const visible=!pauseAll && (i===current || (moving && panel.classList.contains('moving')));
    if (visible) {
      if (!video.hasAttribute('src')) video.src=src;
      video.hidden=false;
      if (video.paused) video.play().catch(()=>{ if (video.paused) video.hidden=true; });
    } else {
      video.pause();
      if (reduced.matches) video.hidden=true;
      if (video.src && Math.abs(i-current)>1 && !panel.classList.contains('moving')) {
        video.removeAttribute('src');
        video.load();
      }
    }
  }
}
function finish() {
  clearTimeout(timer);
  const wasMoving=moving;
  moving=false;
  for (const panel of panels) panel.classList.remove('moving');
  if (wasMoving) media();
}