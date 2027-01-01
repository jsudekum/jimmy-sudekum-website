// CMS-editable SEO defaults. Existing custom copy always wins; these only fill
// blank fields (and replace old placeholder/test copy) so content published
// before these fields existed gains complete metadata on deploy.
export const slugify = value => String(value || '').normalize('NFKD').replace(/\p{M}+/gu,'')
  .toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'project';
const key = title => slugify(title).replace(/-/g,'');

const projectDefaults = {
  nikeafterdark:{slug:'nike-after-dark',client:'Nike',year:2026,uploadDate:'2026-01-01',duration:47,description:"I edited Nike's After Dark Tour Los Angeles film with Conscious Minds, following women runners through a red-lit night race. It is built around momentum, exhaustion, and the feeling of thousands of people deciding the night belongs to them."},
  addelta:{slug:'ad-delta-one',client:'Architectural Digest × Delta',year:2026,uploadDate:'2026-01-01',duration:90,description:"I edited this Architectural Digest and Delta One branded film for Condé Nast, following an interior designer through the suite, the meal, the sketchbook, and the cabin's shift from day to night. Luxury works better when you notice the details instead of announcing them."},
  youngla:{slug:'youngla',client:'YoungLA',duration:43,description:"I edited this YoungLA fashion film with WolfPak Films and director Jimmy Derner. Screen printing, reference photos, industrial rooms, and clothes being made by hand. Still one of the clearest examples of my taste."},
  doordashespnstackingwins:{slug:'doordash-espn-stacking-wins',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with Conscious Minds and director Danielle LeFever. Kendrick Perkins and Malika Andrews argue food versus DashPass savings until Red Panda walks in balancing a tower of bowls."},
  doordashespn:{slug:'doordash-espn-stacking-wins',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with Conscious Minds and director Danielle LeFever. Kendrick Perkins and Malika Andrews argue food versus DashPass savings until Red Panda walks in balancing a tower of bowls."},
  insideff7rebirth:{slug:'inside-final-fantasy-vii-rebirth',client:'Square Enix',year:2024,uploadDate:'2024-03-01',duration:886,description:"I edited documentary episodes for Square Enix's Inside Final Fantasy VII Rebirth series, shaping interviews with the development team and voice cast. Final Fantasy VII was my favorite game growing up, so I cared about getting this one right."},
  kitsch:{slug:'kitsch-real-users',client:'Kitsch',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Kitsch television commercial with Team Win Studios and director Jarad Shannon. Real users talk about fine hair, ingredients, scent, and results they can see, without the usual beauty-ad fog."},
  eucerintextingmyderm:{slug:'eucerin-texting-my-derm',client:'Eucerin',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Eucerin Radiant Tone beauty commercial with Reframe. Nicole Richie texts dermatologist Dr. Nozile while getting red-carpet ready, turning a dark-spot product story into a slightly obsessive conversation."},
  yahoohalloween:{slug:'yahoo-halloween',client:'Yahoo',year:2026,uploadDate:'2026-10-19',duration:76,description:"I edited this vertical Yahoo Mail social film with Conscious Minds. Unread email, reply-all dread, costume-day confusion, and party guests without tickets become a small horror movie about modern communication."},
  doordashespnhighfives:{slug:'doordash-espn-high-fives',client:'DoorDash × ESPN',duration:30,description:"I edited this DoorDash and ESPN commercial with Conscious Minds and director Danielle LeFever. Kendrick Perkins and Malika Andrews turn DashPass savings into an escalating office gift exchange that ends with sunglasses, high fives, and too much food."},
  eucerindermservice:{slug:'eucerin-derm-service',client:'Eucerin',year:2026,uploadDate:'2026-01-01',duration:30,description:"I edited this Eucerin Radiant Tone commercial with Reframe. Nicole Richie finds a red Derm Service phone in her hotel suite and summons Dr. Nozile for the eye cream she forgot. Room service, but dermatology."},
  amazonwhyimhere:{slug:'amazon-why-im-here',client:'Amazon',duration:90,description:"I edited this documentary-style Amazon branded film directed by Lacey Uhlemeyer. Warehouse and delivery employees talk about pride, school, family time, aging, and finding work that leaves room for a life."},
  amazon:{slug:'amazon-why-im-here',client:'Amazon',duration:90,description:"I edited this documentary-style Amazon branded film directed by Lacey Uhlemeyer. Warehouse and delivery employees talk about pride, school, family time, aging, and finding work that leaves room for a life."},
  espntjmaxx:{slug:'espn-tj-maxx-aliyah-boston',client:'ESPN × TJ Maxx',year:2024,uploadDate:'2024-05-01',duration:15,description:"I edited this ESPN and TJ Maxx sports fashion commercial featuring Aliyah Boston. Basketball, trophies, locker-room style, and a floral dress, all in service of expressing every part of who she is."},
  airtablebakerhughes:{slug:'airtable-baker-hughes',client:'Airtable',duration:30,description:"I edited this Airtable B2B customer story with Conscious Minds. Baker Hughes employees explain how HR, health and safety, and product teams use Airtable to coordinate a company-wide transformation."},
  airtable:{slug:'airtable-baker-hughes',client:'Airtable',duration:30,description:"I edited this Airtable B2B customer story with Conscious Minds. Baker Hughes employees explain how HR, health and safety, and product teams use Airtable to coordinate a company-wide transformation."}
};

export const seoDefaults = {
  title:'Jimmy Sudekum | Video Editor for Brands, Commercials & Games',
  description:'Jimmy Sudekum is a video editor for commercials, branded films, social campaigns, documentaries, and games, with work for Nike, Amazon, Starbucks, DoorDash, Delta, ESPN, Riot Games, and Square Enix.',
  image:'https://pub-ae5572eda34d4eb6aaef397990930509.r2.dev/cover_nike_ad.png',
  specialties:'Commercial editing, branded film, social campaigns, documentary editing, game trailers and documentary series, beauty commercials, sports commercials, fashion film',
  linkedin:'https://www.linkedin.com/in/jimmy-sudekum/',
  instagram:'', vimeo:'', youtube:'', resume:''
};

const oldHeadlines = new Set(['My favorite thing about my work is collaborating with others.','My favorite thing about my work\nis collaborating with others.']);
const oldBios = new Set(["From producing to composing to sound mixing, I’ve done virtually every crew role. Some people are specialists, but my background has given me the ability to speak the language of the person I’m working with. In an age where the “human” is less and less central to our daily life, this empathy and understanding is what I’m most proud of."]);

export function enrichContent(input) {
  const content = structuredClone(input || {});
  if (!content.headline || oldHeadlines.has(content.headline.trim()))
    content.headline = 'Good editing is invisible. Great editing has a pulse.';
  if (!content.bio || oldBios.has(content.bio.trim()))
    content.bio = "I’m Jimmy Sudekum, a video editor working across commercials, branded films, social campaigns, documentaries, and games. I’ve cut work for Nike, Amazon, Starbucks, DoorDash, Delta, ESPN, Riot Games, and Square Enix, usually with agencies and directors who need taste, speed, and a calm head when the notes get weird.\n\nI came up through production and sound, so I understand what everyone else is trying to protect. That makes collaboration easier and the work better. My favorite part is still finding the moment nobody knew was there.";
  content.seo = {...seoDefaults, ...(content.seo || {})};
  for (const [name,value] of Object.entries(content.seo))
    if (typeof value === 'string') content.seo[name] = value.trim();
  for (const [name,value] of Object.entries(seoDefaults))
    if (!content.seo[name]) content.seo[name] = value;
  const used = new Set(['title','bio','film','more-work','admin','api']);
  content.projects = Array.isArray(content.projects) ? content.projects : [];
  for (const project of content.projects) {
    const known = projectDefaults[key(project.title)] || {};
    for (const [name,value] of Object.entries(known))
      if (project[name] === undefined || project[name] === '' || project[name] === 0) project[name] = value;
    if (!project.description || /this is only a test/i.test(project.description))
      project.description = known.description || '';
    project.role ||= 'Editor';
    project.client ||= project.agency || '';
    project.slug = slugify(project.slug || known.slug || project.title);
    project.seoTitle ||= project.title + ' | Edited by Jimmy Sudekum';
    project.seoDescription ||= project.description;
    project.alt ||= project.title + ', edited by Jimmy Sudekum';
    project.year ||= 0; project.duration ||= 0; project.uploadDate ||= '';
    for (const name of ['title','description','seoTitle','seoDescription','alt','client','agency','director','role'])
      if (typeof project[name] === 'string') project[name] = project[name].trim();
  }
  // Match the browser's stable duplicate-link allocation, independent of card order.
  for (const project of [...content.projects].sort((a,b)=>String(a.id).localeCompare(String(b.id),'en'))) {
    let slug = project.slug;
    if (used.has(slug)) { let n=2; while (used.has(slug+'-'+n)) n++; slug = slug+'-'+n; }
    project.slug = slug; used.add(slug);
  }
  return content;
}
