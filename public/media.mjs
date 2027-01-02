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
    const video = new URL('https://player.vimeo.com/video/'+parts[i]+'?autoplay=1&playsinline=1&dnt=1&title=0&byline=0&portrait=0&transparent=0');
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
  if (data.seo !== undefined) {
    if (!data.seo || typeof data.seo !== 'object' || Array.isArray(data.seo)) return 'Check the SEO settings.';
    for (const [key,max] of [['title',160],['description',320],['image',2048],['specialties',600],['linkedin',2048],['instagram',2048],['vimeo',2048],['youtube',2048],['resume',2048]])
      if (data.seo[key] !== undefined && !string(data.seo[key],max)) return 'Check the SEO settings.';
    for (const key of ['image','linkedin','instagram','vimeo','youtube','resume'])
      if (data.seo[key] && !/^https:\/\//i.test(data.seo[key])) return 'SEO links need to start with https://.';
  }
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
    for (const [key,max] of [['agencyLabel',40],['directorLabel',40],['description',1200],['slug',120],['client',120],['role',80],['seoTitle',180],['seoDescription',360],['alt',240],['uploadDate',10]])
      if (p[key] !== undefined && !string(p[key],max)) return 'Check the credits, description and SEO fields.';
    if (p.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug)) return 'Project URLs can use lowercase letters, numbers and hyphens.';
    if (p.uploadDate && !/^\d{4}-\d{2}-\d{2}$/.test(p.uploadDate)) return 'Use YYYY-MM-DD for the video publish date.';
    if (p.year !== undefined && (!Number.isInteger(p.year) || p.year < 0 || p.year > 2100)) return 'Check the project year.';
    if (p.duration !== undefined && (!Number.isFinite(p.duration) || p.duration < 0 || p.duration > 86400)) return 'Check the video duration.';
    if (p.loopPhone && (!string(p.loopPhone,2048) || source(p.loopPhone)?.type !== 'direct')) return p.title+' needs a direct MP4 or WebM phone loop, or leave it empty.';
    if (!Number.isFinite(p.focus) || p.focus<0 || p.focus>100) return 'Check the image position.';
  }
  return '';
}
