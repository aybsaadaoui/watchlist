// Film details and IMDb scores from OMDb, series details from TVmaze. Used by the app and by the robot.
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export const norm=s=>plain(String(s||'')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const na=v=>v&&v!='N/A'?v:'',n=v=>{v=parseFloat(String(v||'').replace(',','.'));return isNaN(v)?null:v};
async function omdb(key,q){
  const r=await fetch('https://www.omdbapi.com/?'+new URLSearchParams({apikey:key,...q})),j=await r.json().catch(()=>({}));
  if(r.status==401)throw Object.assign(new Error(/limit/i.test(j.Error)?'limit':'key'),{code:/limit/i.test(j.Error)?'limit':'key'});
  return j.Response=='True'?j:null}
const card=j=>({imdb:j.imdbID,kind:j.Type=='series'?'series':'movie',title:j.Title,year:n(j.Year),runtime:j.Type=='series'?null:n(na(j.Runtime)),genres:na(j.Genre).split(', ').filter(Boolean).slice(0,3),rating:n(na(j.imdbRating)),summary:na(j.Plot),poster:/^https:\/\/m\.media-amazon\.com\//.test(j.Poster)?j.Poster:''});
// ways a screenshot is misread: a stray sign in front ("qe Ronin"), or I and l mixed up ("LITtIE")
export function variants(title){
  const out=[],w=title.split(' ');for(let k=1;k<=2&&k<w.length&&w[k-1].length<4;k++)out.push(w.slice(k).join(' '));
  const at=[...title].flatMap((c,i)=>/[Il1|]/.test(c)?[i]:[]);if(at.length&&at.length<4)for(let m=0;m<2**at.length;m++){const s=[...title];at.forEach((p,i)=>s[p]=m>>i&1?'l':'i');out.push(s.join(''))}
  return[...new Set(out)].filter(x=>norm(x).length>2&&norm(x)!=norm(title))}
// for picking by hand: a link gives that one title, words give a list
export async function search(q,key){
  const id=q.match(/\btt\d{6,10}\b/)?.[0],as=j=>({imdb:j.imdbID,kind:j.Type=='series'?'series':'movie',title:j.Title,year:n(j.Year),poster:/^https:\/\/m\.media-amazon\.com\//.test(j.Poster)?j.Poster:''});
  if(id){const j=await omdb(key,{i:id});return j?[as(j)]:[]}
  const y=q.match(/^(.*\S)\s+\(?((?:19|20)\d\d)\)?$/),tries=y?[[y[1],{y:y[2]}],[y[1],{}],[q,{}]]:[[q,{}]];
  for(const[x,o]of tries){let l=(await omdb(key,{s:x,...o}))?.Search||[];if(!l.length){const j=await omdb(key,{t:x,...o});if(j)l=[j]}
    l=l.filter(j=>j.Type=='movie'||j.Type=='series');if(l.length)return[...new Map(l.map(j=>[j.imdbID,as(j)])).values()]}
  return[]}
export async function details(t,key){
  let c=null;
  if(key){const type=t.kind=='series'?'series':'movie',near=j=>j&&(!t.year||Math.abs(n(j.Year)-t.year)<2),names=[...new Set([t.title,t.original].filter(Boolean).flatMap(x=>[x,plain(x)]))];
    // several films share a name: the length and the score seen on the screenshot tell them apart
    const seen=t.verified===false?null:t.rating,fits=j=>{const l=n(na(j.Runtime)),r=n(na(j.imdbRating));return type=='series'||(!t.runtime||!l||Math.abs(l-t.runtime)<13)&&(!seen||!r||Math.abs(r-seen)<.7)};
    const y=t.year?{y:t.year}:{},hunt=async(x,exact)=>{let j=await omdb(key,{t:x,type,...y});if(j&&near(j)&&fits(j)&&(!exact||norm(j.Title)==norm(x)))return j;if(exact&&!j)return null;
      if(t.year&&!exact){j=await omdb(key,{t:x,type});if(near(j)&&fits(j))return j}
      for(const o of t.year?[y,{}]:[y]){const h=((await omdb(key,{s:x,type,...o}))?.Search||[]).filter(r=>norm(r.Title)==norm(x)&&near(r));if(!h.length)continue;if(h.length>1&&!t.runtime&&!seen)return null;for(const r of h.slice(0,4)){j=await omdb(key,{i:r.imdbID});if(j&&fits(j))return j}return null}return null};
    let j=t.imdb?await omdb(key,{i:t.imdb}):null,fix=false;
    for(const x of names){if(j)break;j=await hunt(x)}
    if(!j&&!t.imdb&&t.title&&t.year)for(const x of variants(t.title)){j=await hunt(x,true);if(j){fix=true;break}}
    if(j)c={...card(j),fix}}
  const kind=c?.kind||t.kind,title=c?.title||t.title;
  if(kind=='series'&&title){
    const r=await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(title)),h=(r.ok?await r.json():[]).map(x=>x.show),y=t.year||c?.year,
      m=h.find(x=>norm(x.name)==norm(title)&&(!y||n(x.premiered)==y))||(!y&&h[0]);
    if(m){const e=await(await fetch(`https://api.tvmaze.com/shows/${m.id}/episodes`)).json(),d=new Date().toISOString().slice(0,10),S=[];for(const x of e)if(x.airdate&&x.airdate<=d)S[x.season-1]=(S[x.season-1]||0)+1;
      c={imdb:'',rating:null,...c,kind,title:m.name,year:n(m.premiered),runtime:null,genres:c?.genres?.length?c.genres:m.genres.slice(0,3),summary:c?.summary||String(m.summary||'').replace(/<[^>]+>/g,'').slice(0,400),poster:c?.poster||m.image?.medium||'',seasons:S.length<100?[...S].map(x=>x||0):[],nextAir:e.find(x=>x.airdate>d)?.airdate||'',tv:m.id}}}
  return c}
// what is known already stays, except a score that was only approximate
export function merge(t,c,fresh){if(!c)return t;const o={...t};if(!o.title||c.fix)o.title=c.title;
  if(c.rating&&(fresh||!t.rating||!t.verified)){o.rating=c.rating;o.verified=true}
  for(const k of['imdb','year','runtime','summary','poster'])if(!o[k]&&c[k])o[k]=c[k];
  if(!o.genres?.length)o.genres=c.genres||[];o.kind=c.kind||o.kind;
  if(o.kind=='series'&&c.seasons){o.seasons=c.seasons;o.nextAir=c.nextAir;if(c.tv)o.tv=c.tv}return o}
export async function score(imdb,key){const j=await omdb(key,{i:imdb});return j?n(na(j.imdbRating)):null}
export function same(a,b){if(a.kind!=b.kind)return false;if(a.imdb&&a.imdb==b.imdb)return true;const k=[norm(a.title),norm(a.original)].filter(Boolean);return[norm(b.title),norm(b.original)].some(x=>x&&k.includes(x))&&(a.kind=='series'||!a.year||!b.year||Math.abs(a.year-b.year)<2)}
export function newId(t,taken){const s=plain(t.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'title',j=s+(t.year?'-'+t.year:''),i=/^me-/.test(j)?'film-'+j:j;   // me- is for MyEpisodes
 let r=i,k=2;while(taken(r))r=i+'-'+k++;return r}
