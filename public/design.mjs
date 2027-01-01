// Site styling chosen in the Editor. Used by the server, the site and the Editor.
const FONTS={Bricolage:'Bricolage,Arial,sans-serif',Helvetica:'"Helvetica Neue",Helvetica,Arial,sans-serif',Avenir:'"Avenir Next",Avenir,Arial,sans-serif',Futura:'Futura,"Century Gothic",Arial,sans-serif',Georgia:'Georgia,serif',Mono:'ui-monospace,Menlo,monospace'};
const F=[ // key, label, type, default, min, max, step
  ['headingFont','Heading font','font','Bricolage'],['bodyFont','Body font','font','Bricolage'],
  ['paper','Light background','color','#f3ede2'],['ink','Dark background and text','color','#0b0b0b'],['accent','Accent','color','#cd4828'],
  ['titleSize','Project title size (%)','range',100,60,160,5],['titleWeight','Project title weight','range',200,200,800,50],['titleCase','Project titles in capitals','check',true],
  ['creditSize','Agency name size on Home (%)','range',100,60,200,5],['creditWeight','Agency name weight','range',550,200,800,50],['headlineSize','Bio headline size (%)','range',100,60,160,5],['headlineWeight','Bio headline weight','range',300,200,800,50],
  ['bioSize','Bio text size (%)','range',100,60,160,5],['archiveSize','“More Work” heading size (%)','range',100,60,160,5],['tileSize','More Work title size (%)','range',100,60,160,5],['linkSize','Navigation link size (%)','range',100,60,160,5]
];
function value(style,[key,,type,def,min,max]) {
  const v=style?.[key];
  if (type==='font') return Object.hasOwn(FONTS,v)?v:def;
  if (type==='color') return /^#[0-9a-f]{6}$/i.test(v)?v:def;
  if (type==='check') return typeof v==='boolean'?v:def;
  return Number.isFinite(v)?Math.min(max,Math.max(min,v)):def;
}
function rules(style) {
  const s=Object.fromEntries(F.map(f=>[f[0],value(style,f)]));
  const sizes=['title','credit','headline','bio','archive','tile','link'].map(n=>`--s-${n}:${s[n+'Size']/100};`).join('');
  return `:root{--paper:${s.paper};--ink:${s.ink};--accent:${s.accent};${sizes}}
body,.caption{font-family:${FONTS[s.bodyFont]}}
h1,h2,.project-name,.tile strong{font-family:${FONTS[s.headingFont]}}
.project-name{font-weight:${s.titleWeight}!important;text-transform:${s.titleCase?'uppercase':'none'}}
.agency{font-weight:${s.creditWeight}}
.copy h2{font-weight:${s.headlineWeight}}`;
}
export const PHONE='(max-width:700px), (max-height:500px) and (pointer:coarse)';
export function designCSS(style) {
  if (!style) return '';
  // Phone settings sit on top of the desktop ones; anything untouched follows desktop.
  return rules(style)+(style.mobile?`\n@media ${PHONE}{${rules({...style,...style.mobile})}}`:'');
}
export function designPage(getDraft,changed) {
  const studio=document.querySelector('#studio'), nav=document.querySelector('header nav');
  const page=document.createElement('section'), toggle=document.createElement('button');
  page.className='details design'; page.hidden=true;
  page.innerHTML='<h1>Design</h1><p class="note">Use Preview to see changes, then Publish. Fonts other than Bricolage may look different on non-Apple devices.</p>';
  let phone=false;
  const current=()=>{const s=getDraft().style; return phone?{...s,...s?.mobile}:s;};
  const tabs=document.createElement('div'), hint=document.createElement('p');
  tabs.className='tabs'; hint.className='note';
  const tabButtons=['Desktop & tablet','Phone'].map((name,i)=>{
    const b=document.createElement('button'); b.type='button'; b.textContent=name;
    b.onclick=()=>{phone=!!i; refresh();};
    tabs.append(b); return b;
  });
  page.append(tabs,hint);
  const inputs=F.map(field=>{
    const [key,label,type,,min,max,step]=field;
    const wrap=document.createElement('label'), input=document.createElement(type==='font'?'select':'input'), out=document.createElement('output');
    if (type==='font') for (const name of Object.keys(FONTS)) input.add(new Option(name));
    else input.type=type==='check'?'checkbox':type;
    if (type==='range') Object.assign(input,{min,max,step});
    input.name=key;
    input.addEventListener('input',()=>{
      const draft=getDraft();
      const v=type==='check'?input.checked:type==='range'?Number(input.value):input.value;
      draft.style=phone?{...draft.style,mobile:{...draft.style?.mobile,[key]:v}}:{...draft.style,[key]:v};
      if (type==='range') out.textContent=' '+input.value;
      changed();
    });
    wrap.append(label,out,input); page.append(wrap);
    return {field,input,out};
  });
  const reset=document.createElement('button');
  reset.type='button';
  page.append(reset); studio.prepend(page);
  const refresh=()=>{
    tabButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(!!i===phone)));
    hint.textContent=phone?'Phone settings follow desktop until you change them here. Preview shows a phone width.':'These also apply to phones unless changed in the Phone tab.';
    reset.textContent=phone?'Make phone match desktop':'Reset whole design to original';
    for (const {field,input,out} of inputs) {
      const v=value(current(),field);
      if (field[2]==='check') input.checked=v; else input.value=v;
      if (field[2]==='range') out.textContent=' '+v;
    }
  };
  reset.onclick=()=>{
    if (phone) delete getDraft().style?.mobile; else delete getDraft().style;
    changed(); refresh();
  };
  // Preview at phone width while the Phone tab is in use.
  document.querySelector('#preview').addEventListener('click',()=>{
    const frame=document.querySelector('#review iframe'), small=!page.hidden && phone;
    frame.style.width=small?'390px':'';
    frame.style.margin=small?'0 auto':'';
  });
  toggle.type='button'; toggle.textContent='Design'; nav.querySelector('#status').after(toggle);
  toggle.onclick=()=>{
    const seo=document.querySelector('#seoPage'), seoToggle=document.querySelector('#seoOpen');
    if (seo) { seo.hidden=true; seo.classList.remove('off'); }
    if (seoToggle) seoToggle.textContent='SEO';
    page.hidden=!page.hidden;
    for (const el of studio.children) if (el!==page && el.tagName!=='FOOTER') el.classList.toggle('off',!page.hidden);
    toggle.textContent=page.hidden?'Design':'Projects';
    refresh();
  };
  return refresh;
}
