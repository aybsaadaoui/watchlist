// Film details and IMDb scores from OMDb, series details from TVmaze. Used by the app and by the robot.
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export const norm=s=>plain(String(s||'')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const na=v=>v&&v!='N/A'?v:'',n=v=>{v=parseFloat(String(v||'').replace(',','.'));return isNaN(v)?null:v};
async function omdb(key,q){
  const r=await fetch('https://www.omdbapi.com/?'+new URLSearchParams({apikey:key,...q})),j=await r.json().catch(()=>({}));
  if(r.status==401)throw Object.assign(new Error(/limit/i.test(j.Error)?'limit':'key'),{code:/limit/i.test(j.Error)?'limit':'key'});
  return j.Response=='True'?j:null}
const card=j=>({imdb:j.imdbID,kind:j.Type=='series'?'series':'movie',title:j.Title,year:n(j.Year),runtime:j.Type=='series'?null:n(na(j.Runtime)),genres:na(j.Genre).split(', ').filter(Boolean).slice(0,3),rating:n(na(j.imdbRating)),summary:na(j.Plot),poster:/^https:\/\/m\.media-amazon\.com\//.test(j.Poster)?j.Poster:''});
export async function details(t,key){
  let c=null;
  if(key){const type=t.kind=='series'?'series':'movie',near=j=>j&&(!t.year||Math.abs(n(j.Year)-t.year)<2),names=[...new Set([t.title,t.original].filter(Boolean).flatMap(x=>[x,plain(x)]))];
    let j=t.imdb?await omdb(key,{i:t.imdb}):null;
    for(const x of names){if(j)break;j=await omdb(key,{t:x,type,...(t.year?{y:t.year}:{})});if(j)break;
      if(t.year){j=await omdb(key,{t:x,type});if(!near(j))j=null}if(j)break;
      const s=await omdb(key,{s:x,type}),h=(s?.Search||[]).filter(r=>norm(r.Title)==norm(x)&&near(r));if(h.length==1)j=await omdb(key,{i:h[0].imdbID})}
    if(j)c=card(j)}
  const kind=c?.kind||t.kind,title=c?.title||t.title;
  if(kind=='series'&&title){
    const r=await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(title)),h=(r.ok?await r.json():[]).map(x=>x.show),y=t.year||c?.year,
      m=h.find(x=>norm(x.name)==norm(title)&&(!y||n(x.premiered)==y))||(!y&&h[0]);
    if(m){const e=await(await fetch(`https://api.tvmaze.com/shows/${m.id}/episodes`)).json(),d=new Date().toISOString().slice(0,10),S=[];for(const x of e)if(x.airdate&&x.airdate<=d)S[x.season-1]=(S[x.season-1]||0)+1;
      c={imdb:'',rating:null,...c,kind,title:m.name,year:n(m.premiered),runtime:null,genres:c?.genres?.length?c.genres:m.genres.slice(0,3),summary:c?.summary||String(m.summary||'').replace(/<[^>]+>/g,'').slice(0,400),poster:c?.poster||m.image?.medium||'',seasons:S.length<100?[...S].map(x=>x||0):[],nextAir:e.find(x=>x.airdate>d)?.airdate||''}}}
  return c}
// what is known already stays, except a score that was only approximate
export function merge(t,c,fresh){if(!c)return t;const o={...t};if(!o.title)o.title=c.title;
  if(c.rating&&(fresh||!t.rating||!t.verified)){o.rating=c.rating;o.verified=true}
  for(const k of['imdb','year','runtime','summary','poster'])if(!o[k]&&c[k])o[k]=c[k];
  if(!o.genres?.length)o.genres=c.genres||[];o.kind=c.kind||o.kind;
  if(o.kind=='series'&&c.seasons){o.seasons=c.seasons;o.nextAir=c.nextAir}return o}
export function same(a,b){if(a.kind!=b.kind)return false;if(a.imdb&&a.imdb==b.imdb)return true;const k=[norm(a.title),norm(a.original)].filter(Boolean);return[norm(b.title),norm(b.original)].some(x=>x&&k.includes(x))&&(a.kind=='series'||!a.year||!b.year||Math.abs(a.year-b.year)<2)}
export function newId(t,taken){const s=plain(t.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'title',i=s+(t.year?'-'+t.year:'');let r=i,k=2;while(taken(r))r=i+'-'+k++;return r}
