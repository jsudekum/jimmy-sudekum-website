// Shared by the editor, publishing endpoint and player. Never accept iframe HTML.
export function source(raw) {
  if (/^\/(media|uploads)\/[a-z0-9-]+\.(mp4|webm)(\?v=[a-f0-9]{16})?$/i.test(raw)) return {type:'direct', url:raw};
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (['youtube.com','youtu.be','youtube-nocookie.com'].includes(host)) {
    const id = host === 'youtu.be' ? parts[0] : parts[0] === 'watch' ? url.searchParams.get('v')
      : ['embed','shorts','live'].includes(parts[0]) ? parts[1] : '';
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    return {type:'embed', url:'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1&rel=0'};
  }
  if (['vimeo.com','player.vimeo.com'].includes(host)) {
    const i = parts.findIndex(s => /^\d+$/.test(s));
    if (i < 0) return null;
    const secret = url.searchParams.get('h') || parts[i+1];
    const video = new URL('https://player.vimeo.com/video/'+parts[i]+'?autoplay=1&playsinline=1&dnt=1');
    if (secret && /^[\w-]+$/.test(secret)) video.searchParams.set('h',secret);
    return {type:'embed', provider:'vimeo', url:video.href};
  }
  if (/\.m3u8$/i.test(url.pathname)) return {type:'hls', url:url.href};
  if (/\.(webm|mp4|m4v)$/i.test(url.pathname) || host === 'cdn.savedly.net') return {type:'direct',url:url.href};
  return null;
}

export const placements = { home:'Home', grid:'More Work', hidden:'Hidden' };

export function validate(data) {
  const string = (s,n) => typeof s === 'string' && s.length <= n;
  if (!data || !string(data.headline,250) || !data.headline.trim() ||
      !string(data.bio,2500) || !string(data.email,254)) return 'Check the headline and bio.';
  if (data.email && !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(data.email)) return 'Check your email address.';
  if (!Array.isArray(data.projects) || data.projects.length>500) return 'Invalid project list.';
  const ids = new Set();
  for (const p of data.projects) {
    if (!p || !string(p.id,80) || !/^[a-z0-9-]+$/.test(p.id) || ids.has(p.id) ||
      !Object.hasOwn(placements,p.place)) return 'Invalid or duplicate project.';
    ids.add(p.id);
    if (!string(p.title,120) || !p.title.trim() || !string(p.agency,120) || !string(p.director,120)) return 'Check your project name and credits.';
    if (!string(p.film,2048) || !source(p.film)) return p.title+' needs a YouTube, Vimeo, MP4, WebM or HLS link.';
    if (!string(p.poster,2048) || !(/^\/(media|uploads)\/[a-z0-9-]+\.(webp|jpe?g|png|avif)$/i.test(p.poster) ||
         (/^https:\/\//i.test(p.poster) && URL.canParse(p.poster)))) return p.title+' needs a cover image.';
    if (!string(p.loop,2048) || (p.loop && source(p.loop)?.type !== 'direct')) return p.title+' needs a direct MP4 or WebM preview, or leave it empty.';
    for (const [key,max] of [['agencyLabel',40],['directorLabel',40],['description',600]])
      if (p[key] !== undefined && !string(p[key],max)) return 'Check the credit labels and description.';
    if (p.loopPhone && (!string(p.loopPhone,2048) || source(p.loopPhone)?.type !== 'direct')) return p.title+' needs a direct MP4 or WebM phone loop, or leave it empty.';
    if (!Number.isFinite(p.focus) || p.focus<0 || p.focus>100) return 'Check the image position.';
  }
  return '';
}
