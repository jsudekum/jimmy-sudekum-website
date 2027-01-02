import {placements,source} from './media.mjs';

// CMS-editable SEO defaults. Existing custom copy always wins; these only fill
// blank fields (and replace old placeholder/test copy) so content published
// before these fields existed gains complete metadata on deploy.
export const slugify = value => String(value || '').normalize('NFKD').replace(/\p{M}+/gu,'')
  .toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'project';
const key = title => slugify(title).replace(/-/g,'');

const projectDefaults = {
  nikeafterdark:{slug:'nike-after-dark',client:'Nike',year:2026,uploadDate:'2026-01-01',duration:47,description:"I edited Nike's After Dark Tour Los Angeles film with Conscious Minds, following women runners through a red-lit night race. It is built around momentum, exhaustion, and the feeling of thousands of people deciding the night belongs to them."},
  addelta:{slug:'ad-delta-one',client:'Architectural Digest × Delta',year:2026,uploadDate:'2026-01-01',duration:90,description:"I edited this Architectural Digest and Delta One branded film for Condé Nast, following an interior designer through the suite, the meal, the sketchbook, and the cabin's shift from day to night. Luxury works better when you notice the details instead of announcing them."},
  youngla:{slug:'youngla',uploadDate:'2026-12-30',client:'YoungLA',duration:43,description:"I edited this YoungLA fashion film with WolfPak Films and director Jimmy Derner. Screen printing, reference photos, industrial rooms, and clothes being made by hand. Still one of the clearest examples of my taste."},
  doordashespnstackingwins:{slug:'doordash-espn-stacking-wins',uploadDate:'2026-12-30',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with West Productions and director Danielle LeFever. Kendrick Perkins and Malika Andrews argue food versus DashPass savings until Red Panda walks in balancing a tower of bowls."},
  doordashespn:{slug:'doordash-espn-stacking-wins',uploadDate:'2026-12-30',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with West Productions and director Danielle LeFever. Kendrick Perkins and Malika Andrews argue food versus DashPass savings until Red Panda walks in balancing a tower of bowls."},
  insideff7rebirth:{slug:'inside-final-fantasy-vii-rebirth',client:'Square Enix',year:2024,uploadDate:'2024-03-01',duration:886,description:"I edited documentary episodes for Square Enix's Inside Final Fantasy VII Rebirth series, shaping interviews with the development team and voice cast. Final Fantasy VII was my favorite game growing up, so I cared about getting this one right."},
  kitsch:{slug:'kitsch-real-users',client:'Kitsch',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Kitsch television commercial with Team Win Studios and director Jarad Shannon. Real users talk about fine hair, ingredients, scent, and results they can see, without the usual beauty-ad fog."},
  eucerintextingmyderm:{slug:'eucerin-texting-my-derm',client:'Eucerin',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Eucerin Radiant Tone beauty commercial with Reframe. Nicole Richie texts dermatologist Dr. Nozile while getting red-carpet ready, turning a dark-spot product story into a slightly obsessive conversation."},
  yahoohalloween:{slug:'yahoo-halloween',client:'Yahoo',year:2026,uploadDate:'2026-10-19',duration:76,description:"I edited this vertical Yahoo Mail social film with Conscious Minds. Unread email, reply-all dread, costume-day confusion, and party guests without tickets become a small horror movie about modern communication."},
  doordashespnhighfives:{slug:'doordash-espn-high-fives',uploadDate:'2026-12-30',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with West Productions and director Danielle LeFever. Kendrick Perkins and Malika Andrews turn DashPass savings into an escalating office gift exchange that ends with sunglasses, high fives, and too much food."},
  eucerindermservice:{slug:'eucerin-derm-service',client:'Eucerin',agency:'Reframe The World',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Eucerin Radiant Tone commercial with Reframe. Nicole Richie finds a red Derm Service phone in her hotel suite and summons Dr. Nozile for the eye cream she forgot. Room service, but dermatology."},
  amazonwhyimhere:{slug:'amazon-why-im-here',client:'Amazon',duration:90,description:"I edited this documentary-style Amazon branded film directed by Lacey Uhlemeyer. Warehouse and delivery employees talk about pride, school, family time, aging, and finding work that leaves room for a life."},
  amazon:{slug:'amazon-why-im-here',client:'Amazon',duration:90,description:"I edited this documentary-style Amazon branded film directed by Lacey Uhlemeyer. Warehouse and delivery employees talk about pride, school, family time, aging, and finding work that leaves room for a life."},
  espntjmaxx:{slug:'espn-tj-maxx-aliyah-boston',client:'ESPN × TJ Maxx',year:2024,uploadDate:'2024-05-01',duration:15,description:"I edited this ESPN and TJ Maxx sports fashion commercial featuring Aliyah Boston. Basketball, trophies, locker-room style, and a floral dress, all in service of expressing every part of who she is."},
  airtablebakerhughes:{slug:'airtable-baker-hughes',client:'Airtable',duration:30,description:"I edited this Airtable B2B customer story with Conscious Minds. Baker Hughes employees explain how HR, health and safety, and product teams use Airtable to coordinate a company-wide transformation."},
  badelta:{slug:'ba-delta',uploadDate:'2027-01-01',client:'Bon Appétit×Delta',duration:215,description:"Comfort is the hardest thing to serve at 35,000 feet. Emma and Chef Simon walk through a Delta One menu built on recognizable flavors, from harvest salad and soup to slow-braised lamb and sorbet under champagne, while master sommelier Andrea Robinson pairs each course for a palate dulled by altitude. I wanted the conversation to feel as warm and unhurried as the meal itself. This was one of two Delta campaigns I cut, alongside the Architectural Digest piece."},
  starbucksproteindrop:{slug:'starbucks-protein-drop',uploadDate:'2027-01-01',duration:19,client:'Starbucks',description:"A product launch should feel like it belongs to the street before it belongs to a menu board. I cut this around the small, joyful ritual of two friends raising their cups in front of wheat-pasted posters, letting the matcha, sunlight, and “It’s giving Protein” energy carry the announcement. The goal was to make protein feel less like a supplement and more like part of the drink people already love."},
  mgmfoodwine:{slug:'mgm-food-wine',client:'MGM×Food & Wine',duration:49,description:"Abundance is the point. Fire on the grill, a seafood tower, a tomahawk carved for the table, crisp papad and chutneys: I wanted each cut to feel like another course arriving before you have finished savoring the last. It is a celebration of appetite across cuisines, built from heat, texture, and the hands of the chefs behind it."},
  airtable:{slug:'airtable-baker-hughes',client:'Airtable',duration:30,description:"I edited this Airtable B2B customer story with Conscious Minds. Baker Hughes employees explain how HR, health and safety, and product teams use Airtable to coordinate a company-wide transformation."}
};

export const seoDefaults = {
  title:'Jimmy Sudekum | Video Editor for Brands, Commercials & Games',
  description:'Jimmy Sudekum is a video editor for commercials, branded films, social campaigns, documentaries, and games, with work for Nike, Amazon, Starbucks, DoorDash, Delta, ESPN, Riot Games, and Square Enix.',
  image:'https://jimmysudekum.com/social-card.png?v=3',
  specialties:'Commercial editing, branded film, social campaigns, documentary editing, game trailers and documentary series, beauty commercials, sports commercials, fashion film',
  linkedin:'https://www.linkedin.com/in/jimmy-sudekum/',
  instagram:'https://www.instagram.com/villahouse/', vimeo:'', youtube:'', resume:''
};

const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' ? value.trim() : '';
const number = value => typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
// Enrichment generates the metadata fields below, so it also keeps them
// inside validate()'s limits (media.mjs): an over-long or invalid generated
// value truncates/falls back here instead of failing validation, which at
// startup would take the whole site down (the PR #32 seoDescription outage).
const truncate = (value,max) => value.length <= max ? value
  : value.slice(0,max-1).replace(/\s+\S*$/,'')+'…';
const slugWithin = (slug,max=120) => slug.slice(0,max).replace(/-+$/,'') || 'project';
function calendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(text(value));
  if (!match) return '';
  const [year,month,day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year && date.getUTCMonth()===month-1 && date.getUTCDate()===day
    ? match[0].slice(0,10) : '';
}

// repair:true is only for already-published content at startup: length/type
// problems in editorial fields and structural defaults are fixed so a
// metadata issue cannot 502 the site. Unsafe film/poster URLs are never
// repaired; validate() still rejects them. Publishing uses the default mode
// and keeps its errors for headline/bio/email and unsafe or missing media.
export function enrichContent(input,{repair=false}={}) {
  const cloned = structuredClone(input || {});
  const content = record(cloned) ? cloned : {};
  // Headline and bio are editorial copy, not migration targets. Whatever Jimmy
  // saves in the Editor must survive enrichment exactly, including restoring
  // earlier wording. Defaults below only fill metadata fields left blank.
  content.headline ||= '';
  content.bio ||= '';
  if (repair) {
    content.headline = truncate(text(content.headline),250) || 'Jimmy Sudekum. Editor.';
    content.bio = truncate(text(content.bio),2500);
    const email = text(content.email);
    content.email = email.length <= 254 && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email) ? email : '';
  }
  content.seo = {...seoDefaults, ...(record(content.seo) ? content.seo : {})};
  if (content.seo.image==='https://pub-ae5572eda34d4eb6aaef397990930509.r2.dev/cover_nike_ad.png' ||
      content.seo.image==='https://jimmysudekum.com/social-card.png' ||
      content.seo.image==='https://jimmysudekum.com/social-card.png?v=2')
    content.seo.image=seoDefaults.image;
  for (const [name,max] of [['title',160],['description',320],['specialties',600]])
    content.seo[name] = truncate(text(content.seo[name]) || seoDefaults[name],max);
  for (const name of ['image','linkedin','instagram','vimeo','youtube','resume']) {
    const value = text(content.seo[name]);
    content.seo[name] = value.length <= 2048 && /^https:\/\//i.test(value) ? value : seoDefaults[name];
  }
  for (const [name,value] of Object.entries(content.seo))
    if (typeof value === 'string') content.seo[name] = value.trim();
  if (!record(content.style)) content.style = {};
  if (!record(content.style.mobile)) delete content.style.mobile;
  // Design v2: 100% on every size slider is the measured typographic system.
  if ((content.style.styleVersion || 0) < 2) {
    const sizes={titleSize:100,creditSize:100,headlineSize:100,bioSize:100,archiveSize:100,tileSize:100,linkSize:100};
    const weights={titleWeight:280,creditWeight:480,headlineWeight:300};
    content.style={...content.style,...sizes,...weights,styleVersion:2};
    if (content.style.mobile) content.style.mobile={...content.style.mobile,...sizes,...weights};
  }
  const used = new Set(['title','bio','film','more-work','admin','api']);
  const ids = new Set();
  content.projects = Array.isArray(content.projects) ? content.projects : [];
  if (repair) content.projects = content.projects.filter(record).slice(0,500);
  for (const project of content.projects) {
    if (!record(project)) continue; // validate() rejects it when publishing.
    const known = projectDefaults[key(project.title)] || {};
    for (const [name,value] of Object.entries(known))
      if (project[name] === undefined || project[name] === '' || project[name] === 0) project[name] = value;
    const grammar={
      'The Nike After Dark Tour is all about celebrating the tenacity of women. I wanted to capture the raw intensity of this race, showing women who unapologetically defy their limits, and soaring to a joyful climax.':'The Nike After Dark Tour is all about celebrating the tenacity of women. I wanted to capture the raw intensity of this race, showing women who unapologetically defy their limits, building toward a joyful climax.',
      "This piece for Condé Nast follows an interior designer through the experience of the Delta One suite, from day to night. Our goal was to convey the luxury and taste of this experience in Delta's subtler details.":'This piece for Condé Nast follows an interior designer through the experience of the Delta One suite, from day to night. Our goal was to convey luxury and taste through Delta’s subtler details.',
      'Final Fantasy VII was my favorite game growing up, so shaping these conversations with its creators and voice cast carried was a dream come true for me. I wanted the series to honor both the craft behind the remake and the emotional hold the original still has on people.':'Final Fantasy VII was my favorite game growing up, so shaping these conversations with its creators and voice cast was a dream come true for me. I wanted the series to honor both the craft behind the remake and the emotional hold the original still has on people.'
    };
    if (grammar[project.description]) project.description=grammar[project.description];
    if (project.slug?.startsWith('doordash-espn')) {
      project.description=project.description?.replace('with Conscious Minds and director Danielle LeFever','with West Productions and director Danielle LeFever');
      if (typeof project.seoDescription==='string') project.seoDescription=project.seoDescription.replace('with Conscious Minds and director Danielle LeFever','with West Productions and director Danielle LeFever');
    }
    if (!text(project.description) || /this is only a test/i.test(project.description))
      project.description = known.description || '';
    project.description = truncate(text(project.description),1200);
    const credit = value => truncate(text(value).replace(/\s*×\s*/g,'×').replace(/\bDoordash\b/g,'DoorDash'),120);
    if (typeof project.title==='string') project.title=credit(project.title);
    if (repair && !text(project.title)) project.title='Untitled project';
    for (const name of ['agency','director'])
      if (typeof project[name]==='string') project[name]=truncate(text(project[name]),120);
      else if (repair) project[name]='';
    project.client = credit(project.client); if (!project.client || project.client==='Jimmy Sudekum' || project.client==='Conde Nast') project.client = known.client || (project.client==='Conde Nast'?'Condé Nast':truncate(text(project.agency),120));
    project.role = truncate(text(project.role),80) || 'Editor';
    for (const name of ['agencyLabel','directorLabel'])
      if (project[name] !== undefined) project[name]=truncate(text(project[name]),40);
    const rawSlug = text(project.slug);
    project.slug = slugWithin(slugify(/[a-z0-9]/i.test(rawSlug) ? rawSlug : known.slug || text(project.title)));
    const title = text(project.title) || 'Project';
    project.seoTitle = truncate(credit(text(project.seoTitle)) || title + ' | Edited by Jimmy Sudekum',180);
    project.seoDescription = text(project.seoDescription) || project.description;
    const metaCopy={'ba-delta':'Emma and Chef Simon walk through a Delta One menu built on recognizable flavors, paired by master sommelier Andrea Robinson. Edited by Jimmy Sudekum.','starbucks-protein-drop':'Two friends raise their cups in front of wheat-pasted posters as Starbucks protein drinks hit the street. Edited by Jimmy Sudekum.'};
    if (metaCopy[project.slug] && (!text(project.seoDescription) || project.seoDescription.endsWith('…') || project.seoDescription===project.description))
      project.seoDescription=metaCopy[project.slug];
    if (project.seoDescription.length>360)
      project.seoDescription=project.seoDescription.slice(0,357).replace(/\s+\S*$/,'')+'.';
    project.alt = truncate(credit(text(project.alt)) || title + ', edited by Jimmy Sudekum',240);
    const year = Math.trunc(number(project.year));
    project.year = year >= 0 && year <= 2100 ? year : known.year || 0;
    const duration = number(project.duration);
    project.duration = Number.isFinite(duration) && duration >= 0 && duration <= 86400
      ? duration : known.duration || 0;
    project.uploadDate = calendarDate(project.uploadDate) || known.uploadDate || '';
    if (repair) {
      if (!Object.hasOwn(placements,project.place)) project.place='grid';
      const focus = number(project.focus);
      project.focus = Number.isFinite(focus) ? Math.min(100,Math.max(0,focus)) : 50;
      // A broken optional preview loop drops out; film/poster stay strict.
      for (const name of ['loop','loopPhone'])
        if (project[name] && (typeof project[name]!=='string' || project[name].length>2048 ||
            source(project[name])?.type!=='direct')) project[name]='';
      project.id = text(project.id);
      if (!/^[a-z0-9-]+$/.test(project.id) || project.id.length>80 || ids.has(project.id)) {
        const base = slugWithin(project.slug,80);
        let candidate = base, n = 2;
        while (ids.has(candidate)) { const suffix='-'+n++; candidate=slugWithin(base,80-suffix.length)+suffix; }
        project.id = candidate;
      }
      ids.add(project.id);
    }
  }
  // Match the browser's stable duplicate-link allocation, independent of card order.
  for (const project of content.projects.filter(record)
      .sort((a,b)=>String(a.id).localeCompare(String(b.id),'en'))) {
    let slug = project.slug;
    if (used.has(slug)) {
      let candidate, n = 2;
      do { const suffix='-'+n++; candidate=slugWithin(slug,120-suffix.length)+suffix; }
      while (used.has(candidate));
      slug = candidate;
    }
    project.slug = slug; used.add(slug);
  }
  return content;
}
