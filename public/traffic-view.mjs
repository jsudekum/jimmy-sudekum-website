const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if (text!==undefined) el.textContent=text;
  if (cls) el.className=cls;
  return el;
};
export function trafficPage(api) {
  const dialog=document.querySelector('#traffic'), range=dialog.querySelector('select'), out=dialog.querySelector('.report');
  async function load() {
    out.replaceChildren(node('p','Loading…','note'));
    const asked=range.value;
    let data;
    try { data=await api('traffic?days='+asked); }
    catch (e) { out.replaceChildren(node('p',e.message,'note')); return; }
    if (asked!==range.value) return;
    if (!data.views) return out.replaceChildren(node('p','No visits in this period yet.','note'));
    const totals=node('div',undefined,'totals');
    for (const [count,label] of [[data.visitors,'Visitors'],[data.views,'Page views']]) {
      const box=node('div',label);
      box.prepend(node('strong',count.toLocaleString()));
      totals.append(box);
    }
    const lists=node('div',undefined,'lists');
    for (const [key,label] of [['places','Where they are'],['sources','Where they came from'],['networks','Network or company'],['pages','Pages'],['devices','Devices']]) {
      const section=node('section');
      section.append(node('h3',label));
      for (const {name,count} of data[key]) {
        const row=node('div',undefined,'entry');
        row.append(node('span',name),node('span',count.toLocaleString()));
        section.append(row);
      }
      if (!data[key].length) section.append(node('p','Unknown so far.','note'));
      lists.append(section);
    }
    const recent=node('section');
    recent.append(node('h3','Recent visits'));
    for (const v of data.recent) {
      const row=node('div',undefined,'entry'), who=node('span',v.place || 'Unknown location');
      who.append(node('small',[v.org,v.source && 'from '+v.source,v.page==='/'?'Home':'More Work',v.device,v.browser].filter(Boolean).join(' · ')));
      row.append(who,node('time',new Date(v.t).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})));
      recent.append(row);
    }
    out.replaceChildren(totals,lists,recent);
  }
  document.querySelector('#trafficOpen').onclick=()=>{dialog.showModal(); load();};
  document.querySelector('#trafficClose').onclick=()=>dialog.close();
  range.onchange=load;
}
