// Finds film and series titles in text read from a screenshot. Used by the app and by the robot.
const YEAR=/\b(19[2-9]\d|20[0-4]\d)\b/,RUN=/\b(?:\d\s?h(?:\s?\d{1,2}\s?m(?:in)?)?|\d{2,3}\s?m(?:in)?)\b/i,TV=/\bTV[\s-]*(?:Mini|Series|Movie|Special)|S[ée]rie (?:TV|t[ée]l[ée]vis[ée]e)/i;
const letters=s=>(s.match(/\p{L}/gu)||[]).length;
const tidy=s=>s.replace(/\s+/g,' ').replace(/^[^\p{L}\p{N}#¡¿"“'(]+/u,'').replace(/[\s|_~=«<>©®—-]+$/u,'').trim();
const junk=s=>/sponsor|^\W*\d{1,2}[:.h]\d\d\b|play trailer|add to watchlist|mark as watched|rent\/buy|^\W*(4G|5G|LTE)\W*$/i.test(s);
const num=m=>m?parseFloat(m[1].replace(',','.')):null;
export function parse(text){
  const L=String(text||'').split(/\r?\n/).map(tidy).filter(Boolean);
  for(let i=0;i<Math.min(L.length,30);i++)if(/^(?:TV (?:Mini )?Series|S[ée]rie.{0,12}|(?:19|20)\d\d(?:\s?[-–]\s?(?:\d{4})?)?)$/i.test(L[i])&&!RUN.test(L[i])){const k=[1,2].find(k=>L[i+k]&&L[i+k].length<30&&(RUN.test(L[i+k])||TV.test(L[i])&&YEAR.test(L[i+k])));if(k)L.splice(i,k+1,L.slice(i,i+k+1).join(' '))}
  const all=L.join('\n');
  const ids=[...new Set([...String(text||'').matchAll(/imdb\.com\/(?:[a-z]{2}\/)?title\/(tt\d{6,10})/g)].map(m=>m[1]))];if(ids.length)return ids.slice(0,25).map(imdb=>({imdb,title:'',original:'',year:null,kind:'movie',runtime:null,rating:null}));
  const rating=num(all.match(/\b(\d[.,]\d)\s*\/\s*10\b/)),minutes=s=>{const m=s.match(/(\d)\s?h(?:\s?(\d{1,2}))?/i);return m?m[1]*60+ +(m[2]||0):null};
  // the IMDb app: title, then "2011  Tous publics  1h 29m" or "TV Series 2005-2022"
  for(let i=1;i<Math.min(L.length,30);i++){
    if(!YEAR.test(L[i])||!(RUN.test(L[i])||TV.test(L[i]))||L[i].length>70)continue;
    let k=i-1,original='';const o=L[k].match(/^(.*?)\s*\((?:original title|titre original)\)/i);
    if(o){original=tidy(o[1]);k--}
    while(k>=0&&(junk(L[k])||letters(L[k])<1&&!/\d/.test(L[k])))k--;
    let title=k>=0?L[k]:original;if(!title)continue;
    // a long title takes two lines
    if(k>0&&!junk(L[k-1])&&letters(L[k-1])>12&&/(?:\b(?:the|of|and|a|to|in|de|du|la|le|et|des)|[:,&])$/i.test(L[k-1]))title=L[k-1]+' '+title;
    if(original)[title,original]=[original,title];   // the original title is the one film databases know
    return[{title,original,year:+L[i].match(YEAR)[0],kind:TV.test(L[i])&&!/movie|special/i.test(L[i])?'series':'movie',runtime:minutes(L[i]),rating}];
  }
  // posts and lists: "Heat (1995)"
  const out=[];for(const m of all.matchAll(/([\p{Lu}\p{N}"“][^()\n]{0,70}?)\s*[(\[]((?:19|20)\d\d)(?:\s?[-–]\s?(\d{4})?)?[)\]]/gu)){const title=tidy(m[1].replace(/^\s*\d{1,2}\s*[.)-]\s+/,''));if(letters(title)&&!out.some(x=>x.title==title))out.push({title,original:'',year:+m[2],kind:/[-–]/.test(m[0].slice(m[1].length))?'series':'movie',runtime:null,rating:null})}
  if(out.length)return out.slice(0,25);
  // the IMDb app, scrolled down: the title is in the bar at the top
  if(/watchlist|mark as watched|episode guide/i.test(all)){const t=L.slice(0,6).find(s=>letters(s)>2&&!junk(s)&&s.length<70);if(t)return[{title:t.replace(/^[<‹(]\s*/,'').replace(/\s*(?:\.{2,}|[•…·]+).*$/,''),original:'',year:null,kind:/episode guide/i.test(all)?'series':'movie',runtime:null,rating}]}
  return[];
}
