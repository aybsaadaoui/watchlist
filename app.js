import{parse}from'./parse.mjs?v=30';import{details as info,search,merge,same,newId,norm,score}from'./lookup.mjs?v=30';

const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const num=(v,a,b)=>{v=parseFloat(v);return v>=a&&v<=b?v:null},str=(v,n)=>typeof v=='string'?v.trim().slice(0,n):'';
const today=()=>{const d=new Date;return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const hm=m=>m?Math.floor(m/60)+'h'+String(m%60).padStart(2,'0'):'';
const day=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})};
let docs=[],feed=[],all=[],pics={},ready=false,failed='',view='want',skip=0,tab='m',busy=null,tT;
const kept={};   // posters fetched from the archive
const pic=t=>{if(kept[t.id])return kept[t.id];const p=t.poster||'';return pics[t.id]&&p.startsWith('posters/')?pics[t.id]:pics[p.slice(8,-4)]||(/^https:\/\/(m\.media-amazon\.com|static\.tvmaze\.com|[\w.]+\.acsta\.net)\/[^"<>\s]+$|^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p)?p:'')};
const art=(t,c='')=>pic(t)?`<img class="art ${c}" src="${pic(t)}" data-p="${esc(t.id||'')}" alt="" loading="lazy">`:`<span class="art blank ${c}">${esc(t.title)}</span>`;
const rate=t=>t.rating?(t.verified?'':'~')+t.rating.toFixed(1):'–';
const ms=()=>all.filter(t=>t.kind=='movie');
const best=(a,b)=>(b.rating||0)-(a.rating||0)||(b.added||0)-(a.added||0);
function toast(m,undo){clearTimeout(tT);const e=$('toast'),b=e.lastChild;e.firstChild.textContent=m;b.hidden=!undo;b.onclick=()=>{e.hidden=true;undo()};e.hidden=false;tT=setTimeout(()=>e.hidden=true,6000)}
/* storage: list.json in the private repository. Changes wait on this phone until GitHub has them */
const J=(k,d)=>{try{return JSON.parse(localStorage.getItem('wl-'+k))??d}catch{return d}},K=(k,v)=>{try{localStorage.setItem('wl-'+k,JSON.stringify(v))}catch{}};
let conf=J('conf',null),list=J('list',null),pend={t:{},s:{},i:{},k:{},m:{},...J('pend',{})},synced='',checked='',timer,sending=null,sent=0,quiet=false;
// where to stream it in France: streams.json, written every night by the robot (streams.py). A service noted by hand counts until the title has been looked up, any other note always shows
let streams=J('streams',null);const strm=t=>streams?.t?.[t.imdb||(t.kind=='series'?'series':'movie')+':'+t.title+'|'+(t.year||'')];
// the services chosen in the filter, kept on this phone: they come first in every list of services
let mySvc=J('svc',[]);const svc=t=>{const l=allSvc(t);return mySvc.length&&l.length>1?[...l.filter(s=>mySvc.includes(s)),...l.filter(s=>!mySvc.includes(s))]:l},hits=t=>!mySvc.length||allSvc(t).some(s=>mySvc.includes(s));
const allSvc=t=>{const e=strm(t),w=t.where||'';return e?[...e.s,...(w&&!e.s.includes(w)&&!/netflix|prime|amazon|disney|canal|apple|paramount|max\b|ocs|arte|rent/i.test(w)?[w]:[])]:w?[w]:[]};
const on=(t,n=99)=>{const l=svc(t);return l.length?l.slice(0,n).join(', ')+(l.length>n?' +'+(l.length-n):''):strm(t)?.r?'Rent or buy':''};
const onPage=t=>{const e=strm(t);return e?`<p><b>${esc(on(t)||'Not streaming in France')}</b></p><p class="small soft">${e.id?`<a href="https://www.themoviedb.org/${e.k=='tv'?'tv':'movie'}/${+e.id}/watch?locale=FR" target="_blank" rel="noopener">Where to watch</a>, by JustWatch`:'By JustWatch'}</p>`:on(t)?`<p>${esc(on(t))}</p>`:''};
async function loadStreams(){try{const s=await gh('/contents/streams.json',{},1);if(s?.t&&s.checked!=streams?.checked){streams=s;K('streams',s);if(ready)draw()}}catch{}}
const b64=s=>{let o='';for(const x of new TextEncoder().encode(s))o+=String.fromCharCode(x);return btoa(o)},un64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt()));
// a second person has a list of their own in the same repository, without MyEpisodes
const WHO=/^[a-z0-9][a-z0-9-]{0,29}$/,home=()=>conf?.who?`/contents/people/${conf.who}/`:'/contents/';
async function gh(path,o={},raw){const r=await fetch(`https://api.github.com/repos/${conf.repo}${path}`,{cache:'no-store',...o,headers:{Authorization:'Bearer '+conf.token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json'}});if(!r.ok)throw Object.assign(new Error('GitHub '+r.status),{status:r.status});return r.status==204?null:r.json()}
function apply(l){l.titles||={};l.settings||={};l.inbox=(l.inbox||[]).filter(x=>!pend.i[x.id]);for(const[k,v]of Object.entries(pend.t))v?l.titles[k]=v:delete l.titles[k];Object.assign(l.settings,pend.s);if(pend.m.drop)delete l.tickets;return l}
function use(){if(!list)return;docs=Object.entries(list.titles).map(([id,d])=>({...d,id})).filter(d=>d.title||d.id.startsWith('me-'));ready=true;mix();draw()}
function queue(kind,k,v,soon){pend[kind][k]=v;K('pend',pend);list=apply(list||{});K('list',list);use();clearTimeout(timer);timer=setTimeout(flush,soon?0:6500)}
const waiting=()=>Object.values(pend).some(o=>Object.keys(o).length);
function flush(){clearTimeout(timer);if(!conf||!waiting())return Promise.resolve();return sending||=sendAll().then(ok=>{sending=null;quiet=!ok;if(waiting())timer=setTimeout(flush,ok?4000:60000)})}
// the list first, then the shared tickets (pend.k): two files
async function sendAll(){const a=['t','s','i','m'].some(g=>Object.keys(pend[g]).length)?await send():true,b=Object.keys(pend.k).length?await sendTickets():true;return a&&b}
async function send(){for(let i=0;;i++)try{const j=await gh(home()+'list.json'),was=structuredClone(pend),l=apply(JSON.parse(un64(j.content))),series=!conf.who&&Object.keys(was.t).some(k=>k.startsWith('me-')||was.t[k]?.kind=='series');
  await gh(home()+'list.json',{method:'PUT',body:JSON.stringify({message:series?'app':'app [skip ci]',sha:j.sha,content:b64(JSON.stringify(l,null,1))})});
  for(const g in was)if(g!='k')for(const k in was[g])if(JSON.stringify(pend[g][k])==JSON.stringify(was[g][k]))delete pend[g][k];K('pend',pend);list=apply(l);K('list',list);sent++;if(series)setTimeout(load,90000);return true}
 catch(e){if([409,422].includes(e.status)&&i<4){await new Promise(r=>setTimeout(r,700*(i+1)));continue}if(!quiet)toast(e.status==401?'Your GitHub token has stopped working. Add a new one in Settings.':'Saved on this phone. It will be sent when GitHub can be reached.');return false}}
async function load(){if(!conf)return;loadCine();loadStreams();if(sending)await sending;const n=sent;try{const[j,s]=await Promise.all([gh(home()+'list.json'),conf.who?null:gh('/contents/shows.json',{},1).catch(e=>{if(e.status==404)return null;throw e})]);if(n!=sent)return load();failed='';list=apply(JSON.parse(un64(j.content)));K('list',list);if(s)shows(s);use();repair();freshen();moveTickets();
  if(!conf.who&&!Object.keys(pics).length){pics=await gh('/contents/posters.json',{},1).catch(()=>({}));K('pics',pics);draw()}flush()}
 catch(e){failed=e.status==401?'Your GitHub token has stopped working. Add a new one in Settings.':e.status==404?'Your list can’t be found. Check the repository name and the token in Settings.':e.status==403?'GitHub refused this token. Check it in Settings.':'You’re offline. This is your list as last loaded.';if(!ready)draw();else toast(failed)}}
function shows(j){feed=j.shows;synced=j.synced;K('shows',j);$('sNote').textContent='Synced with MyEpisodes on '+new Date(synced).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'.'+(j.note?' '+j.note:'');$('accept').hidden=!j.held;checked=j.checked||j.synced}
async function save(t){if(!conf){settings();return false}const{id,...body}=t.feed?{id:t.id,kind:'series',title:t.title,hidden:!!t.hidden,...(t.at?{at:t.at}:{}),w:Object.fromEntries(Object.entries(t.w||{}).filter(([k,v])=>t.ack?.[k]!==v))}:t;queue('t',id,JSON.parse(JSON.stringify(body)));return true}
async function del(t){if(t.feed){const o=list?.titles[t.src];if(await save({...t,hidden:true})){if(o)queue('t',t.src,null);toast('Hidden '+t.title,()=>{save({...t,hidden:false});if(o)queue('t',t.src,o)})}return}if(!conf)return settings();queue('t',t.id,null);toast('Deleted '+t.title,()=>save(t))}
const find=t=>all.find(x=>same(x,t));
async function seen(t){const old={...t},n={...t,status:t.status=='watched'?'want':'watched',watchedAt:t.status=='watched'?null:Date.now()};if(await save(n))toast(n.status=='watched'?'Marked '+t.title+' as watched':t.title+' is back on your list',()=>save(old))}

// a movie that gets a rating has been watched. In the Edit form an unchanged rating changes nothing, so "Watch again" keeps working
function rated(t,v){const n={...t};if(!v)delete n.mine;else if(v!=t.mine){n.mine=v;if(t.status!='watched'){n.status='watched';n.watchedAt=Date.now()}}return n}
const STAR='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>';
const stars=t=>`<div><div class="rate"><p id="xN" role="status">${t.mine?`Your rating: <b>${esc(t.mine)}</b>`:'Rate it, and it goes to Watched'}</p>${t.mine?'<button data-star="0">Remove</button>':''}</div><div class="stars" role="group" aria-label="Your rating">${[1,2,3,4,5,6,7,8,9,10].map(i=>`<button data-star="${i}" class="${i<=(t.mine||0)?'on':''}" aria-pressed="${i==t.mine}" aria-label="${i} out of 10">${STAR}</button>`).join('')}</div></div>`;
async function rateIt(t,v){const old={...t},n=rated({...t,mine:0},v);if(await save(n))toast(!v?'Rating removed from '+t.title:`You rated ${t.title} ${v}`+(n.status!=t.status?'. Moved to Watched':''),()=>save(old))}

/* movies */
function opts(sel,vals,first){const v=sel.value;sel.innerHTML=`<option value="">${first}</option>`+vals.map(x=>`<option>${esc(x)}</option>`).join('');sel.value=vals.includes(v)?v:''}
function drawPick(){
 const want=ms().filter(t=>t.status!='watched');
 if(!ready||!want.length){$('pick').innerHTML=!ready?`<div class="empty"><p>${failed||'Loading your list…'}</p></div>`:'<div class="empty"><h3>Nothing to watch yet</h3><p>Add your IMDb screenshots and the best one lands here.</p><button class="hot" data-add>Add screenshots</button></div>';return}
 const mx=+$('fTime').value,g=$('fGenre').value;
 const c=want.filter(t=>(!mx||t.runtime&&t.runtime<=mx)&&hits(t)&&(!g||(t.genres||[]).includes(g))).sort((a,b)=>!!svc(b).length-!!svc(a).length||best(a,b));
 if(!c.length){$('pick').innerHTML='<div class="empty"><p>Nothing on your list fits all three. Loosen one of them.</p></div>';return}
 const t=c[skip%c.length];
 $('pick').innerHTML=`<div id="ticket"><div data-open="${esc(t.id)}">${art(t)}</div><div class="txt"><h2>${esc(t.title)}</h2><p class="big">${rate(t)}</p><p><b>${esc([hm(t.runtime),on(t,3)||(strm(t)?'Not streaming in France':'No service noted')].filter(Boolean).join(', '))}</b></p><p class="sum">${esc(t.summary)}</p><div class="row"><button class="hot" data-seen="${esc(t.id)}">Watched</button>${c.length>1?'<button data-next>Another</button>':''}</div></div></div>`}
function drawWall(){
 const q=norm($('q').value),so=$('sort').value,a=ms().filter(t=>(t.status=='watched')==(view=='seen')),l=view=='seen'||q?a:a.filter(hits);   // a search looks everywhere
 $('count').textContent=(l.length<a.length?l.length+' of ':'')+a.length+(a.length==1?' movie':' movies');
 const r=l.filter(t=>!q||norm([t.title,t.original,...(t.genres||[])].join('')).includes(q)).sort(so=='runtime'?(a,b)=>(a.runtime||999)-(b.runtime||999):so=='added'?(a,b)=>(b.added||0)-(a.added||0):so=='mine'?(a,b)=>(b.mine||0)-(a.mine||0)||best(a,b):best);
 $('wall').innerHTML=r.map(t=>`<button class="card" data-open="${esc(t.id)}">${art(t)}<b><span>${rate(t)}</span><span class="soft" style="font-weight:400">${hm(t.runtime)}</span></b><span class="t">${esc(t.title)}</span><span class="soft">${esc([view=='seen'&&t.mine?'You: '+t.mine:'',on(t,2)].filter(Boolean).join(', '))}</span></button>`).join('')||(ready?`<p class="soft" style="grid-column:1/-1">${q?'No match.':view=='seen'?'Nothing marked as watched yet.':a.length?'No movie to watch on the services you chose.':'Your list is empty.'}</p>`:'')}
/* series. shows.json says what MyEpisodes has; a tick made here waits in w:{"2-5":time} (minus the time: not watched) until the robot has confirmed it (ack) */
const has=t=>!!pic(t),pos=(a,b)=>a*10000+b,pad=n=>String(n).padStart(2,'0');
function mix(){const m=new Map(docs.map(d=>[d.id,d])),f=feed.map(x=>{const d=m.get(x.id),had=m.has(x.src),o=m.get(x.src)||{};m.delete(x.id);m.delete(x.src);return{rating:o.rating,verified:o.verified,where:o.where,summary:o.summary,genres:o.genres,year:o.year,...x,poster:x.poster||o.poster,...(x.rating?{verified:true}:{}),kind:'series',feed:true,at:d?.at||0,w:d?.w||{},hidden:!!d?.hidden&&!had}}).filter(x=>!x.hidden);all=[...m.values()].filter(d=>!d.id.startsWith('me-')).concat(f)}
const tot=t=>t.feed?t.total:(t.seasons||[]).reduce((a,b)=>a+b,0);
const own=(t,s,e)=>{const v=t.w?.[s+'-'+e];return v&&t.ack?.[s+'-'+e]!==v?v:0};   // a tick the robot hasn't confirmed yet
const base=t=>t.last?pos(...t.last):t.eps[0]?pos(t.eps[0][0],t.eps[0][1])-1:1e9;
const early=t=>t.at&&t.at!==t.atAck&&!Object.keys(t.w).length?t.at:0;             // position saved by an older version
const setOf=t=>t.$set||=(()=>{const o=new Set;for(const[s,r]of Object.entries(t.seen||{}))for(const p of String(r).split(',')){const[a,b]=p.split('-').map(Number);for(let i=a;i<=(b||a);i++)o.add(pos(+s,i))}return o})();
function isSeen(t,s,e){const p=pos(s,e);if(!t.feed)return p<pos(t.s||1,t.e||1);const m=own(t,s,e);if(m)return m>0;return(t.seen?setOf(t).has(p):p<=base(t))||p>base(t)&&p<early(t)}
const marks=t=>Object.keys(t.w).filter(k=>own(t,...k.split('-'))).map(k=>[...k.split('-').map(Number),t.w[k]>0]);
// what's next: the episodes after the last one watched
function top(t){let m=t.seen?0:base(t),b=base(t);if(t.seen)for(const p of setOf(t))if(p<=b&&p>m&&isSeen(t,Math.floor(p/10000),p%10000))m=p;for(const[s,e,on]of marks(t))if(on)m=Math.max(m,pos(s,e));else if(!t.seen&&pos(s,e)<=m)m=pos(s,e)-1;return Math.max(m,early(t)-1)}
const left=t=>t.$left||=(()=>{const m=top(t),l=new Map(t.eps.map(e=>[pos(e[0],e[1]),e]));for(const[s,e,on]of marks(t))if(!on&&!l.has(pos(s,e)))l.set(pos(s,e),[s,e,'']);return[...l].filter(([p,e])=>p>m&&!isSeen(t,e[0],e[1])).sort((a,b)=>a[0]-b[0]).map(x=>x[1])})();
function done(t){if(t.feed){let n=t.watched;for(const[s,e,on]of marks(t)){const h=t.seen?setOf(t).has(pos(s,e)):pos(s,e)<=base(t);if(on&&!h)n++;if(!on&&h)n--}if(early(t))n+=t.eps.filter(e=>pos(e[0],e[1])<t.at).length;return Math.max(0,Math.min(t.total,n))}const s=t.seasons||[];let n=(t.e||1)-1;for(let i=0;i<(t.s||1)-1;i++)n+=s[i]||0;return n}
function nx(t){if(t.feed){const e=left(t)[0];return e?{s:e[0],e:e[1],air:e[2]}:null}return tot(t)&&done(t)>=tot(t)?null:{s:t.s||1,e:t.e||1,air:''}}
const name=(s,e)=>`S${pad(s)}E${pad(e)}`,code=t=>{const n=nx(t);return n?name(n.s,n.e):'the end'};
// tick or untick episodes [[season,episode],…]
async function tick(t,l,on,what){
 if(!l.length)return;let ok;const old={...t};
 if(t.feed){const now=Date.now(),w={...t.w};if(early(t))for(const e of t.eps)if(pos(e[0],e[1])<t.at)w[e[0]+'-'+e[1]]=now;for(const[s,e]of l)w[s+'-'+e]=on?now:-now;ok=await save({...t,w,at:0})}
 else{let[s,e]=on?l.at(-1):l[0];if(on){const k=(t.seasons||[])[s-1];if(k&&e>=k&&t.seasons.length>s){s++;e=1}else e++}ok=await save({...t,s,e})}
 if(ok&&what)toast(what,()=>{const u=all.find(x=>x.id==t.id);if(!u)return;keep(null,()=>t.feed?tick(u,l,!on):save(old))})}
const step=t=>{const n=nx(t);return n&&tick(t,[[n.s,n.e]],true,`${t.title} ${code(t)} watched`)};
const aired=(t,s)=>{const now=today(),v=pg&&cur()===t&&pg.tv;return v?v.eps.filter(e=>e.s==s&&e.air&&e.air<=now).map(e=>[e.s,e.n]):t.feed?left(t).filter(e=>e[0]==s&&!(e[2]>now)):Array.from({length:(t.seasons||[])[s-1]||0},(_,i)=>[+s,i+1])};
function season(t,s){const l=aired(t,s),todo=l.filter(e=>!isSeen(t,e[0],e[1])),on=todo.length>0;return tick(t,on?todo:l,on,`${t.title} season ${s} ${on?'watched':'not watched'}`)}
// whatever was tapped stays under the finger while the screen is redrawn
function keep(sel,f){const at=()=>sel&&document.querySelector(sel)?.getBoundingClientRect().top,a=at(),y=scrollY;f();const b=at();if(a!=null&&b!=null&&Math.abs(b-a)>1)scrollBy(0,b-a);else if(b==null&&scrollY!=y)scrollTo(0,y)}
let order=null,touched=false;   // the list keeps its order while episodes are ticked, and is sorted again on the next visit
function drawShows(sort){
 const now=today(),q=norm($('sq').value),l=all.filter(t=>t.kind=='series'&&(!q||norm(t.title).includes(q))).map(t=>({t,n:nx(t)})).filter(x=>!x.n||q||hits(x.t)),off=mySvc.length&&!q&&!l.some(x=>x.n);   // finished ones and a search: whatever the service
 const by=(a,b)=>(b.n.air||'9').localeCompare(a.n.air||'9')||a.t.title.localeCompare(b.t.title),ids=l=>l.map(x=>x.t.id);
 let go=l.filter(x=>x.n&&!(x.n.air>now)).sort(by),soon=l.filter(x=>x.n&&x.n.air>now).sort((a,b)=>-by(a,b)),end=l.filter(x=>!x.n).sort((a,b)=>a.t.title.localeCompare(b.t.title));
 if(sort||!touched||!order)order=l.length?{go:ids(go),soon:ids(soon),end:ids(end)}:null;
 else{const place=x=>['go','soon','end'].find(k=>order[k].includes(x.t.id)||x.t.src&&order[k].includes(x.t.src)),rank=(k,x)=>{const i=order[k].indexOf(x.t.id);return i<0?order[k].indexOf(x.t.src):i},put=(k,own)=>[...own.filter(x=>!place(x)),...l.filter(x=>place(x)==k).sort((a,b)=>rank(k,a)-rank(k,b))];[go,soon,end]=[put('go',go),put('soon',soon),put('end',end)]}
 const row=({t,n})=>{const T=tot(t),D=Math.min(done(t),T),later=n&&n.air>now,L=t.feed?left(t).filter(e=>!(e[2]>now)):[],k=L.length,s=n?L.filter(e=>e[0]==n.s).length:0,id=esc(t.id);
 return`<div class="show ${has(t)?'':'bare'}">${has(t)?`<div data-open="${id}">${art(t)}</div>`:''}<div class="in"><div class="ttl"><h3 data-open="${id}">${esc(t.title)}</h3>${t.rating?`<span class="small soft">IMDb <b>${rate(t)}</b></span>`:''}</div><p>${!n?'<b>Up to date</b>':later?`<b>${code(t)}</b> airs ${esc(day(n.air))}`:`Next up: <b>${code(t)}</b>`}${k>1?` <span class="soft">${k} episodes to watch</span>`:''}</p>${T?`<div class="prog" role="img" aria-label="${D} of ${T} episodes watched"><i style="width:${D/T*100}%"></i></div>`:''}${on(t)?`<p class="small soft">${esc(on(t,3))}</p>`:''}${t.nextAir&&t.nextAir>=now?`<p class="small">New episode ${esc(day(t.nextAir))}</p>`:''}<div class="row">${!n||later?'':`<button class="hot" data-step="${id}">Watched ${code(t)}</button>`}${!later&&s>1?`<button data-season="${id}">Whole season ${n.s}</button>`:''}<button data-open="${id}">Episodes</button></div></div></div>`};
 const was=$('shows').querySelector('details')?.open,todo=go.filter(x=>x.n&&!(x.n.air>now)).length;
 $('shows').innerHTML=(off&&ready?'<p class="soft" style="margin-top:20px">No series to watch on the services you chose.</p>':'')+(soon.length?`<h2 style="margin:20px 0 12px">Coming soon</h2>${soon.map(row).join('')}`:'')+(go.length?`<h2 style="margin:28px 0 12px">${todo} to watch</h2>${go.map(row).join('')}`:'')+(end.length?`<details ${was||q?'open':''}><summary>${end.length} up to date or finished</summary><ul class="end">${end.map(({t})=>`<li><button data-open="${esc(t.id)}">${esc(t.title)}${t.rating?` <b class="small">${rate(t)}</b>`:''}${on(t)?`<br><span class="small soft">${esc(on(t,2))}</span>`:''}</button></li>`).join('')}</ul></details>`:'')||`<p class="soft">${!ready?failed||'Loading…':q?'No match.':'No series yet. Add one with the button below.'}</p>`;
 $('refresh').hidden=!conf||!!conf.who}

/* the page of one series: details and episodes from TVmaze, kept on the phone for next time */
let pg=null;const cur=()=>pg&&all.find(t=>t.id==pg.id||t.src&&t.src==pg.id);
const plainText=h=>new DOMParser().parseFromString(h||'','text/html').body.textContent.trim();
function openShow(t){for(const d of document.querySelectorAll('dialog[open]'))d.close();const y=tab=='s'?scrollY:0;if(tab!='s')go('s');pg={id:t.id,open:new Set,text:new Set,tv:null,msg:'Loading the episodes…',y};history.pushState({show:t.id},'');drawPage();scrollTo(0,0);tvLoad(t,pg)}
function closeShow(){if(!pg)return;const y=pg.y;pg=null;drawPage();drawShows();scrollTo(0,y)}
async function tvLoad(t,me){
 const box=await(globalThis.caches?.open('tvmaze')||Promise.reject()).catch(()=>null),slot='/tv/'+t.id,show=v=>{if(pg!=me)return;const first=!me.tv;me.tv=v;if(first){const u=cur()||t,n=nx(u);me.open.add(n?n.s:v.eps.at(-1)?.s)}drawPage()};
 const c=await box?.match(slot).then(r=>r?.json()).catch(()=>null);if(c){show(c);if(Date.now()-c.at<432e5&&(c.score||!key()||t.feed&&t.rating))return}
 try{let id=t.tv;
  if(!id){const m=t.title.match(/^(.*?)\s*\(((?:19|20)\d\d)\)$/),nm=m?m[1]:t.title,y=m?+m[2]:t.year,h=(await(await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(nm))).json()).map(x=>x.show).filter(s=>norm(s.name)==norm(nm));id=(h.find(s=>y&&parseInt(s.premiered)==y)||(!y||h.length==1)&&h[0])?.id}
  if(!id)throw new Error('none');
  const r=await fetch(`https://api.tvmaze.com/shows/${+id}?embed=episodes`);if(!r.ok)throw new Error(r.status);const j=await r.json(),pick=o=>o?.image?.medium||'';
  const v={at:Date.now(),year:parseInt(j.premiered)||null,end:parseInt(j.ended)||null,on:j.status=='Running',net:j.network?.name||j.webChannel?.name||'',genres:j.genres||[],stars:j.rating?.average||null,imdb:j.externals?.imdb||'',run:j.averageRuntime||j.runtime||null,sum:plainText(j.summary),img:pick(j),score:c?.score||null,
   eps:(j._embedded?.episodes||[]).filter(e=>e.number).map(e=>({s:e.season,n:e.number,name:e.name||'',air:e.airdate||'',run:e.runtime||null,sum:plainText(e.summary),img:pick(e)}))};
  show(v);if(v.imdb&&key()&&!(t.feed&&t.rating))try{v.score=await score(v.imdb,key());show(v)}catch{}
  await box?.put(slot,new Response(JSON.stringify(v)))}
 catch(e){if(!me.tv&&conf&&t.tv){const v=await gh(home()+'archive/shows/'+ +t.tv+'.json',{},1).catch(()=>null);if(v?.eps)return show(v)}
  if(pg==me&&!me.tv){me.msg=e.message=='none'?'TVmaze has no episode list for this title.':'The episode list can’t be loaded. Check your connection.';drawPage()}}}
function drawPage(){
 $('page').hidden=!pg;$('series').hidden=tab!='s'||!!pg;if(!pg)return;const t=cur();if(!t){$('page').innerHTML='<div class="h1"><button data-back>‹ Series</button></div>';return}
 const v=pg.tv,now=today(),n=nx(t),T=tot(t),D=Math.min(done(t),T),eps=v?.eps.length?v.eps:t.feed?t.eps.map(e=>({s:e[0],n:e[1],name:'',air:e[2],sum:''})):[],id=esc(t.id);
 const ne=n&&eps.find(e=>e.s==n.s&&e.n==n.e),na=n?.air||ne?.air||'',later=na>now,more=n&&!later?aired(t,n.s).filter(e=>!isSeen(t,e[0],e[1])).length:0,img=pic(t)||(/^https:\/\/static\.tvmaze\.com\/[^"<>\s]+$/.test(v?.img||'')?v.img:'');
 const facts=[v?.year?v.year+(v.on?'–':v.end&&v.end!=v.year?'–'+v.end:''):t.year,v?.net,v?.run?v.run+' min':''].filter(Boolean).join(', '),sc=t.feed&&t.rating||v?.score||t.rating,stars=[sc?'IMDb '+sc.toFixed(1):'',v?.stars?'TVmaze '+v.stars.toFixed(1):''].filter(Boolean).join(', ');
 const ep=e=>{const k=e.s+'-'+e.n,on=isSeen(t,e.s,e.n),wait=!e.air||e.air>now,open=pg.text.has(k);return`<li><button class="tick" data-ep="${k}" aria-pressed="${on}" aria-label="${name(e.s,e.n)} watched" ${wait&&!on?'disabled':''}></button><button class="ept" data-txt="${k}" aria-expanded="${open}"><b>${e.n}. ${esc(e.name||'Episode '+e.n)}</b><span class="small soft">${e.air?esc((wait?'Airs ':'')+day(e.air)):'No date yet'}${e.run?', '+esc(e.run)+' min':''}</span></button>${open?`<div class="sum">${/^https:\/\/static\.tvmaze\.com\/[^"<>\s]+$/.test(e.img||'')?`<img src="${e.img}" alt="" loading="lazy">`:''}<p>${esc(e.sum||'No description yet.')}</p></div>`:''}</li>`};
 const block=s=>{const l=eps.filter(e=>e.s==s),a=l.filter(e=>e.air&&e.air<=now),w=l.filter(e=>isSeen(t,e.s,e.n)).length,open=pg.open.has(s),all=a.length&&a.every(e=>isSeen(t,e.s,e.n));return`<div class="sea"><button class="tog" data-sea="${s}" aria-expanded="${open}"><h3>Season ${s}</h3><span class="small soft">${w} of ${l.length} watched</span></button><button data-all="${s}" ${a.length?'':'disabled'}>${all?'Unmark all':'Mark all'}</button></div>${open?`<ul class="eps">${l.map(ep).join('')}</ul>`:''}`};
 $('page').innerHTML=`<div class="h1"><button data-back>‹ Series</button></div><div class="hero">${img?`<div><img class="art" src="${img}" data-p="${id}" alt=""></div>`:''}<div><h1>${esc(t.title)}</h1><p>${esc(facts)}</p><p class="soft">${esc((v?.genres.length?v.genres:t.genres||[]).join(', '))}</p>${stars?`<p><b>${esc(stars)}</b></p>`:''}${onPage(t)}</div></div>
 ${T?`<div class="prog" role="img" aria-label="${D} of ${T} episodes watched"><i style="width:${D/T*100}%"></i></div><p class="small soft" style="margin-top:6px">${D} of ${T} episodes watched</p>`:''}
 <div class="next">${n?`<p class="small">${later?'Airs '+esc(day(na)):'Next up'}</p><h2>${name(n.s,n.e)}${ne?.name?' '+esc(ne.name):''}</h2>${ne?.sum?`<p class="clip">${esc(ne.sum)}</p>`:''}${later?'':`<div class="row"><button class="hot" data-pstep>Watched</button>${more>1?`<button data-all="${n.s}" data-n>Whole season ${n.s}</button>`:''}</div>`}`:`<h2>${v&&!v.on&&v.end?'Finished':'Up to date'}</h2><p>You’ve watched everything that has aired.</p>`}</div>
 ${v?.sum||t.summary?`<p style="margin:16px 0">${esc(v?.sum||t.summary)}</p>`:''}
 ${t.feed?'':`<p class="small soft" style="margin:12px 0">${conf?.who?'Ticking':'Not linked to MyEpisodes yet, so ticking'} an episode also ticks the ones before it.</p>`}
 ${v?.eps.length?'':`<p class="soft" role="status">${esc(v?'TVmaze has no episode list for this title.':pg.msg)}</p>`}${[...new Set(eps.map(e=>e.s))].map(block).join('')}
 <div class="row" style="margin-top:24px"><a class="btn" href="${imdb({...t,imdb:t.imdb||v?.imdb})}" target="_blank" rel="noopener">Open on IMDb</a>${t.feed?'':'<button data-edit>Edit or fix</button>'}<button data-hide>${t.feed?'Hide show':'Delete'}</button></div>`}
function drawInbox(){const l=list?.inbox||[],n=lost().length;$('inbox').innerHTML=(n&&key()?`<div class="note"><span class="small">${n==1?'1 title wasn’t':n+' titles weren’t'} found on IMDb.</span><button class="hot" data-fixall style="flex:none">Fix</button></div>`:'')+l.map(x=>`<div class="note"><span class="small">${x.why=='low'?`<b>${esc(x.item.title)}</b> is rated ${esc(x.item.rating)}, below your minimum.`:`No title found in what you shared: “${esc((x.text||'').slice(0,60))}”`}</span><span style="display:flex;gap:6px;flex:none">${x.why=='low'?`<button class="hot" data-keep="${esc(x.id)}">Add</button>`:`<button class="hot" data-find="${esc(x.id)}">Find it</button>`}<button data-drop="${esc(x.id)}">Dismiss</button></span></div>`).join('')}
function draw(){drawInbox();const w=ms().filter(t=>t.status!='watched');svcName();opts($('fGenre'),[...new Set(w.flatMap(t=>t.genres||[]))].sort(),'Genre');drawPick();drawWall();drawShows();drawPage();drawCine();drawDuo();drawTickets()}
/* the filter: any number of services, the same for movies and series */
function svcName(){const n=mySvc.length;for(const b of document.querySelectorAll('[data-svcs]')){b.textContent=!n?'Services':n==1?mySvc[0]:n+' services';b.setAttribute('aria-label','Streaming services: '+(mySvc.join(', ')||'all'))}$('wX').disabled=!n}
function svcList(){const kind=tab=='s'?'series':'movie',n={},here={};for(const t of all)if(t.kind=='movie'?t.status!='watched':nx(t))for(const s of allSvc(t)){n[s]=(n[s]||0)+1;if(t.kind==kind)here[s]=(here[s]||0)+1}for(const s of mySvc)n[s]||=0;
 const l=Object.keys(n).sort((a,b)=>n[b]-n[a]||a.localeCompare(b));$('wL').innerHTML=l.map(s=>`<button data-svc="${esc(s)}" aria-pressed="${mySvc.includes(s)}">${esc(s)} <span class="small">${here[s]||0}</span></button>`).join('')||'<p class="soft">The services aren’t known yet. They arrive during the night.</p>';$('wN').textContent='The numbers are your '+(tab=='s'?'series':'movies')+' to watch.';svcName();if(!$('w').open)$('w').showModal()}
function setSvc(l){mySvc=l;K('svc',l);skip=0;for(const b of $('wL').children)if(b.dataset.svc!=null)b.setAttribute('aria-pressed',l.includes(b.dataset.svc));svcName();drawPick();drawWall();drawShows(true)}
function go(t){tab=t;pg=null;touched=false;$('movies').hidden=t!='m';$('cinema').hidden=t!='c';drawPage();drawShows(true);$('tM').setAttribute('aria-pressed',t=='m');$('tS').setAttribute('aria-pressed',t=='s');$('tC').setAttribute('aria-pressed',t=='c');scrollTo(0,0)}

/* cinema: cinema.json is written every night by the robot (cinema.py) */
let cine=J('cine',null),cineMsg='Loading…';
async function loadCine(){loadTickets();loadTimes();if(duo.on)loadOthers();try{const c=await gh('/contents/cinema.json',{},1);if(c?.films){cine=c;K('cine',c)}}catch(e){cineMsg=e.status==404?'The first list is on its way. Come back tomorrow.':'The list can’t be loaded. Check your connection.'}drawCine()}
// the same film on the list: by IMDb number, else by title when one of the two has no number
const names=new WeakMap,named=t=>{let n=names.get(t);if(!n)names.set(t,n=[norm(t.title),norm(t.original)].filter(Boolean));return n};
const inList=(l,f)=>{const k=[f.title,f.fr,f.original].map(norm).filter(Boolean);return f.imdb&&l.find(t=>t.imdb==f.imdb)||l.find(t=>!(t.imdb&&f.imdb)&&named(t).some(x=>k.includes(x))&&(!t.year||!f.year||Math.abs(t.year-f.year)<2))},mine=f=>inList(ms(),f);
// the best ones not watched yet
const unseen=(k,n)=>[...(cine[k]||[]),...(cine.next?.[k]||[])].filter(id=>cine.films[id]&&mine(cine.films[id])?.status!='watched').slice(0,n).sort((a,b)=>cine.films[b].rating-cine.films[a].rating);
const where=f=>Object.entries(f.at||{}).map(([n,k])=>`<p class="small"><b>${esc(n)}</b> ${Array.isArray(k)?esc(k.join(', ')):`(${+k})`}</p>`).join('');
const film=f=>({kind:'movie',imdb:f.imdb,title:f.title,original:f.original||(norm(f.fr)!=norm(f.title)?f.fr:''),year:f.year,runtime:f.runtime,genres:f.genres||[],rating:f.rating,verified:true,summary:f.summary||'',poster:f.poster||''});
const state=t=>!t?'':t.status=='watched'?t.mine?'You rated it '+t.mine:'Watched':'On your list';
function drawCine(){
 if(!cine){$('films').innerHTML=`<p class="empty soft" role="status">${esc(conf?cineMsg:'Connect your list to get started.')}</p>`;return}
 const row=(id,i)=>{const f=cine.films[id];if(!f)return'';const t=mine(f),k=esc(id);return`<li class="film"><button data-film="${k}" aria-label="${esc(f.title)}, details">${art({...f,id:''})}<span class="no">${i+1}</span></button><div class="in"><button data-film="${k}"><h3>${esc(f.title)}</h3></button>${f.fr&&norm(f.fr)!=norm(f.title)?`<p class="small soft">${esc(f.fr)}</p>`:''}<p><span class="big">${rate(f)}</span> <span class="small soft">${esc([hm(f.runtime),(f.genres||[]).slice(0,2).join(', ')].filter(Boolean).join(', '))}</span></p>${where(f)}<div class="row">${t?`<span class="small soft">${esc(state(t))}</span>`:`<button data-want="${k}">Add to my list</button>`}</div></div></li>`};
 const top=unseen('top',10),anim=unseen('anim',5),block=(h,l)=>l.length?`<h2 style="margin:28px 0 12px">${h}</h2><ol style="list-style:none;padding:0;gap:0">${l.map(row).join('')}</ol>`:'';
 $('films').innerHTML=`<p class="soft small">New films showing at Pathé and UGC in ${esc(cine.area||'France')}, best IMDb score first, without the ones you’ve watched. Updated ${esc(new Date(cine.checked).toLocaleDateString(undefined,{day:'numeric',month:'long'}))}.${cine.note?' '+esc(cine.note):''}</p>${block('Top '+top.length,top)}${block('Top '+anim.length+' animation',anim)}${top.length||anim.length?'':'<p class="empty">You’ve watched everything on this list.</p>'}`}
async function want(id){const f=anyFilm(id);if(!f)return;if(!conf)return settings();if(!ready||mine(f))return;const k=await store(film(f));if(k)toast('Added '+f.title,()=>queue('t',k,null))}
function filmPage(id){
 const f=anyFilm(id);if(!f)return;const t=mine(f),D=$('d'),y=D.open?D.scrollTop:0;
 $('dB').innerHTML=`<div class="top"><div><h2>${esc(f.title)}</h2>${f.fr&&norm(f.fr)!=norm(f.title)?`<p class="soft">In France: ${esc(f.fr)}</p>`:''}</div><button data-x>Close</button></div><div class="hero"><div>${art({...f,id:''})}</div><div><p style="font:400 52px/1 'League Gothic',Impact,sans-serif">${rate(f)}</p><p class="soft small">IMDb, ${esc((+f.votes||0).toLocaleString())} votes</p><p style="margin-top:8px">${esc([f.year,hm(f.runtime)].filter(Boolean).join(', '))}</p><p class="soft">${esc((f.genres||[]).join(', '))}</p>${f.date?`<p class="small">In cinemas since ${esc(day(f.date))}</p>`:''}${where(f)}</div></div>
 <div class="row"><a class="btn hot" href="https://www.allocine.fr/seance/film-${parseInt(id.slice(5))||''}/" target="_blank" rel="noopener">Showtimes</a>${t?`<button id="xO">${esc(state(t))}</button>`:`<button id="xA">Add to my list</button>`}</div>${timesOf(id)}${stars({mine:t?.mine})}<p>${esc(f.summary||'')}</p><p><a href="${imdb(f)}" target="_blank" rel="noopener">Open on IMDb</a></p>`;
 if(!D.open)D.showModal();D.scrollTop=y;
 if($('xO'))$('xO').onclick=()=>{const u=mine(f);if(u)details(u)};if($('xA'))$('xA').onclick=async()=>{await want(id);if(D.open)filmPage(id)};
 for(const b of $('dB').querySelectorAll('[data-star]'))b.onclick=async()=>{const v=+b.dataset.star,u=mine(f);if(!ready||!conf)return;if(u)await rateIt(u,v);else{const k=await store(film(f)),n=k&&all.find(x=>x.id==k);if(!n)return;if(await save(rated(n,v)))toast(`You rated ${f.title} ${v}. Added to Watched`,()=>queue('t',k,null))}if(D.open){filmPage(id);$('dB').querySelector(`.stars [data-star="${v||1}"]`)?.focus({preventScroll:true})}}}

/* tickets: codes bought in advance, in tickets.json, shared by everyone in this repository. A deleted one stays as null, so an old copy can't bring it back */
const TK=['Pathé','UGC'];let tkOn=false;
let wallet=J('wallet',{tickets:{}}),fetched=false,walletN=0;
async function loadTickets(){if(!conf)return;const n=walletN;try{const w=await gh('/contents/tickets.json',{},1).catch(e=>{if(e.status==404)return{};throw e});if(n!=walletN)return;wallet={...w,tickets:w.tickets||{}};fetched=true;K('wallet',wallet);moveTickets()}catch{}drawTickets()}
async function sendTickets(){for(let i=0;;i++)try{const j=await gh('/contents/tickets.json').catch(e=>{if(e.status==404)return null;throw e}),was={...pend.k},w=j?JSON.parse(un64(j.content)):{};w.tickets={...w.tickets,...was};
  await gh('/contents/tickets.json',{method:'PUT',body:JSON.stringify({message:'tickets [skip ci]',...(j?{sha:j.sha}:{}),content:b64(JSON.stringify(w,null,1))})});
  walletN++;wallet=w;fetched=true;K('wallet',w);for(const k in was)if(JSON.stringify(pend.k[k])==JSON.stringify(was[k]))delete pend.k[k];K('pend',pend);moveTickets();drawTickets();return true}
 catch(e){if([409,422].includes(e.status)&&i<4){await new Promise(r=>setTimeout(r,700*(i+1)));continue}if(!quiet)toast(e.status==401?'Your GitHub token has stopped working. Add a new one in Settings.':'Saved on this phone. It will be sent when GitHub can be reached.');return false}}
// tickets still in this person's own list (version 22): copied to the shared file first, removed from the list once they are there
function moveTickets(){const old=Object.entries(list?.tickets||{});if(!old.length||!fetched)return;const code=t=>t.type+plain(t.code),have=new Set(Object.values(wallet.tickets).filter(Boolean).map(code)),miss=old.filter(([id,t])=>!(id in wallet.tickets)&&!have.has(code(t)));if(!miss.length)return queue('m','drop',1);for(const[id,t]of miss)if(!(id in pend.k))queue('k',id,t)}
const tickets=()=>Object.entries({...list?.tickets,...wallet.tickets,...pend.k}).filter(([,t])=>t).map(([id,t])=>({...t,id})),gone=t=>!!t.until&&t.until<today(),plain=c=>String(c).replace(/\s/g,'').toUpperCase();
function drawTickets(){if(!tkOn)return;const all=tickets(),live=all.filter(t=>!t.used&&!gone(t)).sort((a,b)=>(a.until||'9').localeCompare(b.until||'9')||a.added-b.added),off=all.filter(t=>t.used||gone(t)).sort((a,b)=>(b.used||0)-(a.used||0));
 $('tkN').innerHTML=TK.map(k=>`<div class="left"><b>${live.filter(t=>t.type==k).length}</b>${k} left</div>`).join('')+'<p class="small soft" style="grid-column:1/-1">Shared: what one of you adds or uses shows on both phones.</p>';
 const until=t=>{if(!t.until)return'';if(gone(t))return'Expired '+day(t.until);const n=Math.round((Date.parse(t.until)-Date.parse(today()))/864e5);return'Until '+day(t.until)+(n>30?'':n?`<br><b>${n} day${n>1?'s':''} left</b>`:'<br><b>last day</b>')};
 const row=t=>`<div class="tk ${t.used||gone(t)?'off':''}" data-tk="${esc(t.id)}"><code>${esc(t.code)}</code>${t.until||t.used?`<p class="soft">${[t.used?'Used '+esc(new Date(t.used).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})):'',t.used?'':until(t)].filter(Boolean).join(', ')}</p>`:''}<div class="tkB">${t.used?'<button data-tkuse>Not used</button>':`<button class="hot" data-tkcopy>Copy</button>${gone(t)?'':'<button data-tkuse>Used</button>'}`}<button data-tkdel aria-label="Delete">×</button></div></div>`;
 const was=$('tkL').querySelector('details')?.open;
 $('tkL').innerHTML=TK.map(k=>{const l=live.filter(t=>t.type==k);return l.length?`<h2 style="margin:18px 0 8px;font-size:26px">${k}</h2><div class="tkG">${l.map(row).join('')}</div>`:''}).join('')+(off.length?`<details ${was?'open':''}><summary>${off.length} used or expired</summary>${TK.map(k=>{const l=off.filter(t=>t.type==k);return l.length?`<h3 style="margin:12px 0 8px;font-size:22px">${k}</h3><div class="tkG">${l.map(row).join('')}</div>`:''}).join('')}</details>`:'')||`<p class="soft" style="margin-top:20px">${ready?'No tickets yet. Tap “Add tickets” and paste the codes.':conf?'Loading…':'Connect your list to get started.'}</p>`}
function addTickets(){if(!conf)return settings();const say=m=>$('tkM').textContent=m;if(!ready)return say('Your list hasn’t loaded yet. Try again in a moment.');
 const type=$('tkT').value,until=/^20\d\d-\d\d-\d\d$/.test($('tkU').value)?$('tkU').value:'',codes=$('tkC').value.split('\n').map(x=>x.trim().slice(0,200)).filter(Boolean);if(!codes.length){$('tkC').focus();return}
 if(until&&until<today())return say('That date has passed.');const have=new Set(tickets().filter(t=>t.type==type).map(t=>plain(t.code))),now=Date.now();let n=0,twice=0;
 for(const code of codes){if(have.has(plain(code))){twice++;continue}have.add(plain(code));queue('k','tk-'+(now+n).toString(36)+Math.random().toString(36).slice(2,6),{type,code,until,added:now+n,used:null});n++}
 if(n){$('tkC').value='';K('tkLast',{type,until})}say((n?`Added ${n} ${type} ticket${n>1?'s':''}.`:'Nothing added.')+(twice?` ${twice} ${twice>1?'were':'was'} already there.`:''))}
{const l=J('tkLast',{});if(TK.includes(l.type))$('tkT').value=l.type;if(l.until>=today())$('tkU').value=l.until}   // same cinema and date as the last ticket
// the iPhone's own paste: a code pasted right after another one goes on the next line. No button of ours: iOS asks for permission each time a page reads the clipboard
$('tkC').addEventListener('paste',e=>{const f=e.target,s=(e.clipboardData?.getData('text')||'').trim();if(!s)return;e.preventDefault();const b=f.value.slice(0,f.selectionStart);f.setRangeText((b&&!/\s$/.test(b)?'\n':'')+s,f.selectionStart,f.selectionEnd,'end');f.scrollTop=f.scrollHeight;$('tkM').textContent=''});
$('tkA').onclick=addTickets;$('tkL').addEventListener('click',async e=>{const b=e.target.closest('button'),t=b&&tickets().find(t=>t.id==b.closest('[data-tk]')?.dataset.tk);if(!t)return;const{id,...v}=t,put=x=>queue('k',id,x);
 if(b.dataset.tkcopy!=null)try{await navigator.clipboard.writeText(t.code);toast('Copied '+t.type+' ticket')}catch{toast('It couldn’t be copied. Hold your finger on the code instead')}
 else if(b.dataset.tkuse!=null){put({...v,used:v.used?null:Date.now()});toast(v.used?'Back with the unused tickets':t.type+' ticket used',()=>put(v))}else if(b.dataset.tkdel!=null){put(null);toast('Deleted '+t.type+' ticket',()=>put(v))}});

/* together: two films in the same cinema that start and end within GAP minutes of each other. times.json is written by cinema.py too */
const GAP=30;let times=J('times',null),others=J('others',[]),timesMsg='Loading the times…',duo={on:false,a:'',b:'',day:'',more:6,at:{},...J('duo',{})};
const anyFilm=id=>cine?.films[id]||times?.films[id],saveDuo=()=>K('duo',{room:duo.room,lang:duo.lang,who:duo.who});
const stamp=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,16),dayN=n=>{const d=new Date;d.setDate(d.getDate()+n);return stamp(d).slice(0,10)};
const mins=s=>Date.parse(s.slice(0,16)+'Z')/6e4,clock=m=>new Date(m*6e4).toISOString().slice(11,16);
async function loadTimes(){if(!conf)return;try{const t=await gh('/contents/times.json',{},1);if(t?.shows){times=t;K('times',t)}}catch(e){timesMsg=e.status==404?'The first times are on their way. Come back tomorrow.':'The times can’t be loaded. Check your connection.'}drawDuo()}
// the other people's movies: only what is needed to recognise a film
async function loadOthers(){if(!conf)return;try{const l=(await gh('/contents/people').catch(e=>{if(e.status==404)return[];throw e})).filter(x=>x.type=='dir'&&WHO.test(x.name)&&x.name!=conf.who).map(x=>[x.name,'/contents/people/'+x.name+'/list.json']);if(conf.who)l.unshift(['','/contents/list.json']);
  const got=await Promise.all(l.map(async([id,p])=>{const j=await gh(p,{},1);return{id,name:String(j.name||'Your partner').slice(0,40),l:Object.values(j.titles||{}).filter(t=>t.kind=='movie').map(t=>({title:t.title,original:t.original,imdb:t.imdb,year:t.year,status:t.status}))}}));others=got;K('others',got)}catch{}drawDuo()}
const them=()=>others.find(o=>o.id==duo.who)||others[0]||{id:'',name:'Your partner',l:[]};
const slots=(room,id,day,now)=>(times.shows[room]?.[id.slice(5)]||[]).filter(s=>s.startsWith(day)&&s.slice(0,16)>=now&&(!duo.lang||s.slice(17,19)==duo.lang)).map(s=>({t:mins(s),l:s.slice(17)}));
// what one person can choose from: the best rated films and those on either list, without the ones they've seen; their own list first
function offer(room,day,now,me,you){const o=[];for(const ac in times.shows[room]||{}){const id='cine-'+ac,f=anyFilm(id);if(!f?.runtime)continue;const t=inList(me,f),own=t&&t.status!='watched';if(t&&!own||!own&&!cine?.films[id]&&(inList(you,f)?.status||'watched')=='watched')continue;const l=slots(room,id,day,now);if(l.length)o.push({id,f,own:!!own,l})}return o.sort((x,y)=>y.own-x.own||(y.f.rating||0)-(x.f.rating||0))}
// sessions that go together, least waiting first
function fits(A,B,a,b){const g=new Map,both=a&&b;for(const x of A)if(!a||x.id==a)for(const y of B)if((!b||y.id==b)&&x.id!=y.id){const own=x.own+y.own;
  for(const s of x.l)for(const u of y.l){const ds=u.t-s.t,de=u.t+y.f.runtime-s.t-x.f.runtime;if(Math.abs(ds)>GAP||Math.abs(de)>GAP)continue;const p={x,y,s,u,ds,de,w:Math.abs(ds)+Math.abs(de),own},k=both?s.t+s.l+u.t+u.l:[x.id,y.id].sort().join();(g.get(k)||g.set(k,[]).get(k)).push(p)}}
 const out=[];for(let[k,l]of g){const own=Math.max(...l.map(p=>p.own)),one=l.find(p=>p.own==own);l=l.filter(p=>p.x==one.x).sort((p,q)=>p.w-q.w||p.s.t-q.s.t);out.push({k,l,own})}   // two films without a choice: once, each for the one who has it on their list
 const r=o=>(o.l[0].x.f.rating||0)+(o.l[0].y.f.rating||0);return out.sort((p,q)=>p.l[0].w-q.l[0].w||(both?p.l[0].s.t-q.l[0].s.t:q.own-p.own||r(q)-r(p)))}
const waits=(p,o)=>{const say=(d,first,when)=>{const m=Math.abs(d);return`${first?'You wait':o+' waits'} ${m} min ${when}`},a=p.ds?say(p.ds,p.ds<0,'at the start'):'Start together',b=p.de?say(p.de,p.de>0,'at the end'):'finish together';return a+(p.ds&&p.de?'. ':', ')+(p.ds?b:b.replace(/^You /,'you '))};
const dayName=d=>d==dayN(0)?'Today':d==dayN(1)?'Tomorrow':new Date(d+'T12:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'short'});
const roomName=r=>r?r.c+' '+r.n:'';
let plans={};
function drawDuo(){
 $('films').hidden=duo.on||tkOn;$('duo').hidden=!duo.on;$('tick').hidden=!tkOn;$('cF').setAttribute('aria-pressed',!duo.on&&!tkOn);$('cT2').setAttribute('aria-pressed',tkOn);$('cD').setAttribute('aria-pressed',duo.on);if(!duo.on)return;
 if(!times){$('duo').innerHTML=`<p class="empty soft" role="status">${esc(conf?timesMsg:'Connect your list to get started.')}</p>`;return}
 const o=them(),now=stamp(new Date),T0=dayN(0),T1=dayN(1),days=[...new Set([T0,T1,...Object.values(times.shows).flatMap(r=>Object.values(r).flatMap(l=>l.map(s=>s.slice(0,10))))])].filter(d=>d>=T0).sort(),day=days.includes(duo.day)?duo.day:T0,R=Object.entries(times.rooms).sort((a,b)=>roomName(a[1]).localeCompare(roomName(b[1])));if(!times.rooms[duo.room])duo.room=R[0]?.[0];
 const room=duo.room,A=offer(room,day,now,ms(),o.l),B=offer(room,day,now,o.l,ms());if(!A.some(x=>x.id==duo.a))duo.a='';if(!B.some(x=>x.id==duo.b))duo.b='';
 const sc={};for(const s of $('duo').querySelectorAll('.strip'))sc[s.dataset.strip]=s.scrollLeft;
 if(!$('duoF'))$('duo').innerHTML=`<div class="duoF" id="duoF">${[['room','Cinema'],['day','Day'],['lang','Language'],['who','With']].map(([k,n])=>`<select data-duo="${k}" aria-label="${n}"></select>`).join('')}</div><div id="duoB"></div>`;
 // a menu stays the same element: on the iPhone, replacing it while it is open leaves its list on the screen
 const sel=(k,l,v)=>{const e=$('duoF').querySelector(`[data-duo=${k}]`),h=l.map(([i,n])=>`<option value="${esc(i)}">${esc(n)}</option>`).join('');if(e.was!=h){e.innerHTML=h;e.was=h}if(e.value!=v)e.value=v;e.hidden=l.length<2};
 const strip=(k,who,l,v)=>`<h2 style="margin:18px 0 6px">${esc(who)}</h2><div class="strip" data-strip="${k}"><button data-pick="${k}" data-id="" aria-pressed="${!v}"><span class="art blank">Any film</span><span class="t">Suggest</span></button>${l.map(x=>`<button data-pick="${k}" data-id="${esc(x.id)}" aria-pressed="${v==x.id}">${art({...x.f,id:''})}<span class="t">${esc(x.f.title)}</span><span class="soft">${rate({...x.f,verified:true})}${x.own?', on '+(k=='a'?'your':'the')+' list':''}</span></button>`).join('')}</div>`;
 const G=fits(A,B,duo.a,duo.b);plans={};
 const lane=(c,who,x,s,z,len)=>`<div class="lane ${c}"><p><span><b>${esc(who)}</b> ${esc(x.f.title)}${s.l?` <span class="small">${esc(s.l)}</span>`:''}</span><span>${clock(s.t)} – ${clock(s.t+x.f.runtime)}</span></p><div class="track"><i style="margin-left:${(s.t-z)/len*100}%;width:${x.f.runtime/len*100}%"></i></div></div>`;
 const card=g=>{const i=Math.min(duo.at[g.k]||0,g.l.length-1),p=g.l[i],z=Math.min(p.s.t,p.u.t),len=Math.max(p.s.t+p.x.f.runtime,p.u.t+p.y.f.runtime)-z;plans[g.k]=p;const seen=new Set([p.s.t]),rest=g.l.map((q,j)=>[q,j]).filter(([q])=>!seen.has(q.s.t)&&seen.add(q.s.t)).sort((a,b)=>a[0].s.t-b[0].s.t);
  return`<article class="pair" data-pair="${esc(g.k)}"><h3>${esc(waits(p,o.name))}</h3>${lane('a','You',p.x,p.s,z,len)}${lane('b',o.name,p.y,p.u,z,len)}${rest.length?`<div class="chips"><span class="small">Other times</span>${rest.map(([q,j])=>`<button data-at="${j}">${clock(q.s.t)}</button>`).join('')}</div>`:''}<div class="row"><button data-send>Send</button><a class="btn" href="https://www.allocine.fr/seance/salle_gen_csalle=${encodeURIComponent(room)}.html" target="_blank" rel="noopener">Book</a></div></article>`};
 const late=times.day<day&&!times.rooms[room]?.w,none=()=>{if(late&&!A.length&&!B.length)return'<p class="empty">No times for this day yet. They arrive during the night.</p>';if(!A.length||!B.length)return'<p class="empty">Nothing left to choose here. Try another day, language or cinema.</p>';if(duo.a&&duo.a==duo.b)return'<p class="empty">You both picked the same film. Any session works.</p>';
  const else_=R.filter(([c])=>c!=room&&fits(offer(c,day,now,ms(),o.l),offer(c,day,now,o.l,ms()),duo.a,duo.b).length);return`<div class="empty"><p>No two sessions start and end within ${GAP} minutes of each other here.${else_.length?' It works in:':' Try “Any film” for one of you.'}</p>${else_.length?`<div class="chips">${else_.map(([c,r])=>`<button data-room="${esc(c)}">${esc(roomName(r))}</button>`).join('')}</div>`:''}</div>`};
 sel('room',R.map(([c,r])=>[c,roomName(r)]),room);sel('day',days.map(d=>[d,dayName(d)]),day);sel('lang',[['','Any language'],['VF','French (VF)'],['VO','Original (VO)']],duo.lang||'');sel('who',others.map(x=>[x.id,'With '+x.name]),o.id);
 $('duoB').innerHTML=`${times.note?`<p class="small soft" style="margin-top:12px">${esc(times.note)}</p>`:''}${late&&(A.length||B.length)?`<p class="small soft" style="margin-top:12px">The times of this day aren’t complete yet, evenings above all. The rest arrives during the night.</p>`:''}
 ${strip('a','You',A,duo.a)}${strip('b',o.name,B,duo.b)}
 <h2 style="margin:16px 0 0">${G.length?G.length+(duo.a&&duo.b?G.length>1?' matches':' match':G.length>1?' pairs of films':' pair of films'):'No match'}</h2>${G.length?G.slice(0,duo.more).map(card).join(''):none()}${G.length>duo.more?'<button data-more style="width:100%;margin-top:12px">Show more</button>':''}
 <p class="small soft" style="margin-top:16px">Times from ${esc(new Date(times.checked).toLocaleString(undefined,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))}. End times don’t count ads and trailers. Check the time when you book.</p>`;
 for(const s of $('duo').querySelectorAll('.strip'))s.scrollLeft=sc[s.dataset.strip]||0}
async function sendPlan(p){const line=(x,s,w)=>`${clock(s.t)}–${clock(s.t+x.f.runtime)} ${x.f.title}${s.l?' ('+s.l+')':''} for ${w}`,text=[`Cinema: ${roomName(times.rooms[duo.room])}, ${new Date(p.s.t*6e4).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})}`,line(p.x,p.s,'me'),line(p.y,p.u,'you')].join('\n');
 if(navigator.share)try{await navigator.share({text});return}catch(e){if(e.name=='AbortError')return}navigator.clipboard?.writeText(text).then(()=>toast('Copied. Paste it in a message.'))}
function duoClick(e){const g=k=>e.target.closest(`[data-${k}]`),at=(s,f)=>{f();keep(s,drawDuo)};let x;
 if(x=g('pick')){const k=x.dataset.pick,id=x.dataset.id;at(`[data-strip="${k}"]`,()=>{duo[k]=duo[k]==id?'':id;duo.more=6;duo.at={}});$('duo').querySelector(`[data-pick="${k}"][data-id="${CSS.escape(duo[k])}"]`)?.focus({preventScroll:true})}
 else if(x=g('at')){const k=g('pair').dataset.pair;at(`[data-pair="${CSS.escape(k)}"]`,()=>duo.at[k]=+x.dataset.at)}else if(g('send')){const p=plans[g('pair').dataset.pair];if(p)sendPlan(p)}else if(g('more'))at('',()=>duo.more+=10)
 else if(x=g('room')){duo.room=x.dataset.room;duo.at={};saveDuo();drawDuo()}}
// the times of one film, cinema by cinema: a day at a time, first the next day that has any
let filmDay={};
function timesOf(id){if(!times)return'';const now=stamp(new Date),R=Object.entries(times.rooms).map(([c,r])=>[roomName(r),(times.shows[c]?.[id.slice(5)]||[]).filter(s=>s.slice(0,16)>=now)]).filter(x=>x[1].length).sort((a,b)=>a[0].localeCompare(b[0])),days=[...new Set(R.flatMap(x=>x[1].map(s=>s.slice(0,10))))].sort();if(!days.length)return'';
 if(filmDay.id!=id)filmDay={id};const day=days.includes(filmDay.d)?filmDay.d:days[0],nm=d=>d==dayN(0)?'Today':d==dayN(1)?'Tomorrow':new Date(d+'T12:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric'});
 const l=R.map(([n,s])=>[n,s.filter(x=>x.startsWith(day))]).filter(x=>x[1].length).map(([n,s])=>`<p class="small"><b>${esc(n)}</b><br>${['VF','VO',''].map(k=>[k,[...new Set(s.filter(x=>x.slice(17,19)==k).map(x=>x.slice(11,16)))]]).filter(x=>x[1].length).map(([k,v])=>`${k} ${v.map(esc).join(', ')}`).join('<br>')}</p>`);
 return`<details id="fT" ${filmDay.open?'open':''}><summary>Times ${esc(day<=dayN(1)?dayName(day).toLowerCase():dayName(day))}</summary><div style="display:grid;gap:10px;margin-top:8px">${days[0]>today()?'<p class="small soft">No more times today.</p>':''}<div class="chips">${days.map(d=>`<button data-fday="${esc(d)}" aria-pressed="${d==day}" class="small ${d==day?'hot':''}">${esc(nm(d))}</button>`).join('')}</div>${l.join('')}</div></details>`}
$('dB').addEventListener('click',e=>{const b=e.target.closest('[data-fday]');if(!b)return;filmDay.d=b.dataset.fday;filmDay.open=true;$('fT').outerHTML=timesOf(filmDay.id);$('fT').querySelector('[aria-pressed=true]').focus({preventScroll:true})});
$('dB').addEventListener('toggle',e=>{if(e.target.id=='fT')filmDay.open=e.target.open},true);

/* details */
function details(t,edit){
 const isNew=!t.id,m=t.kind=='movie',g=(t.genres||[]).join(', ');
 const f=(i,l,v,a='')=>`<label for="${i}">${l}<input id="${i}" value="${esc(v)}" ${a}></label>`;
 $('dB').innerHTML=edit?`<div class="top"><h2>${isNew?'Add by hand':'Edit'}</h2><button data-x>Close</button></div>
 <label for="eK">Type<select id="eK"><option value="movie">Movie</option><option value="series">Series</option></select></label>${f('eT','Title',t.title)}
 <div class="two">${f('eY','Year',t.year,'inputmode="numeric"')}${f('eR','IMDb rating',t.rating,'inputmode="decimal"')}${f('eM','Minutes',t.runtime,'inputmode="numeric"')}${f('eW','Where to watch',t.where)}${m?f('eO','Your rating, 1 to 10',t.mine,'inputmode="numeric"'):''}${f('eS','Next season',t.s||1,'inputmode="numeric"')}${f('eE','Next episode',t.e||1,'inputmode="numeric"')}</div>${f('eG','Genres, separated by commas',g)}<button class="hot" id="eSave">Save</button>`
 :`<div class="top"><h2>${esc(t.title)}</h2><button data-x>Close</button></div><div class="hero"><div>${art(t)}</div><div>${t.feed?`<p><b>${done(t)} of ${tot(t)}</b> episodes watched</p><p class="soft">${nx(t)?'Next up: '+code(t):'Up to date'}</p>`:`<p style="font:400 52px/1 'League Gothic',Impact,sans-serif">${rate(t)}</p><p class="soft small">${t.rating?t.verified?'IMDb':'IMDb, approximate':'No rating yet'}</p>`}<p style="margin-top:8px">${esc([t.year,hm(t.runtime)].filter(Boolean).join(', '))}</p><p class="soft">${esc(g)}</p>${onPage(t)}</div></div>${m?stars(t):''}<p>${esc(t.summary)}</p>
 <div class="row">${m?`<button class="hot" id="xS">${t.status=='watched'?'Watch again':'Watched'}</button>`:nx(t)&&!(nx(t).air>today())?`<button class="hot" id="xS">Watched ${code(t)}</button>`:''}${!t.feed?`<button id="xL">Look up again</button><button id="xF">Wrong title?</button>`:''}</div>
 <div class="row">${t.feed?'':'<button id="xE">Edit</button>'}<button id="xD">${t.feed?'Hide show':'Delete'}</button></div><p id="xM" role="status" class="small soft"></p><p><a href="${imdb(t)}" target="_blank" rel="noopener">Open on IMDb</a></p>`;
 const D=$('d');if(!D.open)D.showModal();D.scrollTop=0;
 if(edit){$('eK').value=t.kind;$('eSave').onclick=async()=>{const ti=$('eT').value.trim();if(!ti){$('eT').focus();return}const r=num(String($('eR').value).replace(',','.'),.1,10);
  const n={status:'want',added:Date.now(),summary:'',...t,asis:true,kind:$('eK').value,title:ti,year:num($('eY').value,1880,2100),rating:r,verified:r!=null&&(r!=t.rating||!!t.verified),runtime:num($('eM').value,1,900),where:$('eW').value.trim(),genres:$('eG').value.split(',').map(s=>s.trim()).filter(Boolean),s:num($('eS').value,1,99)||1,e:num($('eE').value,1,9999)||1};
  if($('eO')){const o=num($('eO').value,1,10);Object.assign(n,rated({...n,mine:t.mine},o&&Math.round(o)));if(!o)delete n.mine}
  if(isNew){if(find(n)){toast(ti+' is already on your list');return}n.id=newId(n,i=>all.some(x=>x.id==i))}if(await save(n)){D.close();if(isNew)go(n.kind=='movie'?'m':'s');toast('Saved '+ti+(m&&n.status=='watched'&&t.status!='watched'?'. Moved to Watched':''))}}}
 else{for(const b of $('dB').querySelectorAll('[data-star]'))b.onclick=async()=>{const u=all.find(x=>x.id==t.id)||t,v=+b.dataset.star,y=D.scrollTop;await rateIt(u,v);if(!D.open)return;details(all.find(x=>x.id==t.id)||u);D.scrollTop=y;$('dB').querySelector(`.stars [data-star="${v||1}"]`)?.focus({preventScroll:true})};if($('xS'))$('xS').onclick=()=>{D.close();m?seen(t):step(t)};if($('xE'))$('xE').onclick=()=>details(t,true);$('xD').onclick=()=>{D.close();del(t)};if($('xF'))$('xF').onclick=()=>fix(t);
  if($('xL'))$('xL').onclick=async e=>{e.target.disabled=true;$('xM').textContent='Looking it up…';try{const r=await info(t,key()),c=merge(all.find(x=>x.id==t.id)||t,r,true);if(!r&&key()){fix(t,{note:'Nothing found under this title.'});return}if(r)await save(c);if(D.open)details(c);toast(!key()?'Add your OMDb key in Settings to get IMDb ratings':r?.rating?'Updated '+t.title:'No IMDb rating found')}catch(x){$('xM').textContent=err(x);e.target.disabled=false}}}}

/* picking the right title by hand */
const imdb=t=>/^tt\d+$/.test(t.imdb||'')?'https://www.imdb.com/title/'+t.imdb+'/':'https://www.imdb.com/find/?q='+encodeURIComponent(((t.original||t.title||'')+' '+(t.year||'')).trim());
function lost(){return all.filter(t=>!t.feed&&!t.imdb&&!t.poster&&!t.asis&&!t.seasons?.length&&t.status!='watched')}
function fixAll(){const l=lost();if(l.length)fix(l[0],{note:l.length>1?l.length+' titles left to fix.':'',next:fixAll})}
function fix(t,o={}){
 const old=t.id?all.find(x=>x.id==t.id):null,D=$('d'),q0=[t.title,t.year].filter(Boolean).join(' ');let run=0;
 $('dB').innerHTML=`<div class="top"><h2>Find the right title</h2><button data-x>Close</button></div>${o.note?`<p class="small soft">${esc(o.note)}</p>`:''}${o.img?`<img class="seen" src="${esc(o.img)}" alt="Your screenshot">`:''}${o.text?`<p class="small soft">You shared: “${esc(o.text)}”</p>`:''}
 <label for="fQ">Title, or a link from IMDb<input id="fQ" value="${esc(q0)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label>
 <div class="row"><button class="hot" id="fS">Search</button><a class="btn" id="fI" target="_blank" rel="noopener">Open IMDb</a></div><p id="fM" role="status" class="small soft"></p><div class="res" id="fR"></div>
 <p class="small soft">Not in the results? On IMDb, open the right page, share it, copy the link and paste it above.</p>
 <div class="row">${old||t.title?`<button id="fK">${old?'Keep as it is':'Add as typed'}</button>`:''}${old||o.drop?`<button id="fD">${old?'Delete':'Discard'}</button>`:''}</div>`;
 const end=(x,id)=>{D.close();if(x)o.done?.(x,id);else o.drop?.();o.next?.()},tell=m=>{if($('fM'))$('fM').textContent=m};
 const find=async()=>{const q=$('fQ').value.trim(),me=++run;$('fR').innerHTML='';if(!q){$('fQ').focus();return}if(!key()){tell('Add your OMDb key in Settings first, or use Edit to fill it in by hand.');return}
  tell('Searching…');let l;try{l=await search(q,key())}catch(e){if(me==run)tell(err(e));return}if(me!=run||!$('fR'))return;
  tell(l.length?'Tap the right one.':/\btt\d{6,}/.test(q)?'OMDb doesn’t have this page yet.':'Nothing found. Try the original title, or paste the IMDb link.');
  const id=q.match(/\btt\d{6,10}\b/)?.[0];if(!l.length&&id){const b=document.createElement('button');b.textContent='Fill it in by hand';b.onclick=()=>details({...(old||{kind:'movie',title:''}),imdb:id},true);$('fR').append(b)}
  for(const c of l){const b=document.createElement('button');b.className='hit';b.innerHTML=`<span>${art(c)}</span><span><b>${esc(c.title)}</b><br><span class="small soft">${esc([c.year,c.kind=='series'?'Series':'Movie'].filter(Boolean).join(', '))}</span></span>`;b.onclick=()=>pick(c);$('fR').append(b)}};
 const pick=async c=>{for(const b of $('fR').children)b.disabled=true;tell('Getting the details…');let r;try{r=await info({kind:c.kind,imdb:c.imdb,title:'',year:c.year},key())}catch(e){tell(err(e));for(const b of $('fR').children)b.disabled=false;return}
  const x={original:'',genres:[],summary:'',poster:'',rating:null,runtime:null,...c,...r,kind:r?.kind||c.kind,title:r?.title||c.title,verified:!!r?.rating};x.poster||=c.poster;delete x.fix;
  if(x.kind=='series'){x.s=old?.s||1;x.e=old?.e||1}
  const twin=all.find(y=>y.id!=t.id&&same(y,x));
  if(twin){if(old){queue('t',old.id,null);toast(x.title+' was already on your list. This copy is deleted.',()=>save(old))}else toast(x.title+' is already on your list');return end(twin,twin.id)}
  if(old){if(!await save({...x,id:old.id,where:old.where||'',status:old.status,added:old.added,watchedAt:old.watchedAt??null,...(old.mine?{mine:old.mine}:{})}))return;toast('Now '+x.title,()=>save(old));end(x,old.id)}
  else{const id=await store(x);if(id){toast('Added '+x.title);end(x,id)}}};
 $('fS').onclick=find;$('fQ').onkeydown=e=>{if(e.key=='Enter')find()};$('fI').href=imdb(t);$('fQ').oninput=()=>{const q=$('fQ').value.trim();$('fI').href=imdb(q?{title:q}:t);if(/\btt\d{7,}/.test(q))find()};
 if($('fK'))$('fK').onclick=async()=>{const x={genres:[],summary:'',poster:'',...t,asis:true};if(old){await save({...old,asis:true});end(old,old.id)}else{const id=await store(x);if(id)end(x,id)}};
 if($('fD'))$('fD').onclick=()=>{if(old)del(old);end(null)};
 if(!D.open)D.showModal();D.scrollTop=0;if(q0&&key())find()}
/* titles saved before the lookup got better, or while offline: tried once more, quietly */
let repairing=false;const tried=J('tried',{});
async function repair(){if(repairing||busy||!key())return;repairing=true;try{for(const t of lost()){const k=t.id+'|'+t.title;if(tried[k])continue;const r=await info(t,key());tried[k]=1;K('tried',tried);const c=all.find(x=>x.id==t.id);if(r&&c){const x=merge(c,r,true);if(!all.some(y=>y.id!=x.id&&same(y,x)))await save(x)}}}catch{}repairing=false}

/* without MyEpisodes, new episodes come straight from TVmaze: each series once a day */
let fresh=false;
async function freshen(){if(fresh||!conf?.who)return;fresh=true;const at=J('fresh',{});
 try{for(const{id,tv}of all.filter(t=>t.kind=='series'&&t.tv)){if(Date.now()-(at[id]||0)<72e6)continue;
  const r=await fetch(`https://api.tvmaze.com/shows/${+tv}/episodes`);if(!r.ok)throw 0;const l=await r.json(),d=today(),S=[];for(const x of l)if(x.airdate&&x.airdate<=d)S[x.season-1]=(S[x.season-1]||0)+1;
  const t=all.find(x=>x.id==id);if(t&&S.length&&S.length<100){const seasons=[...S].map(x=>x||0),nextAir=l.find(x=>x.airdate>d)?.airdate||'';let s=t.s||1,e=t.e||1;while(e>(seasons[s-1]||0)&&seasons.length>s&&e>((t.seasons||[])[s-1]||0)){s++;e=1}
   if(JSON.stringify([seasons,nextAir,s,e])!=JSON.stringify([t.seasons,t.nextAir||'',t.s||1,t.e||1]))await save({...t,seasons,nextAir,s,e})}
  at[id]=Date.now();K('fresh',at);await new Promise(r=>setTimeout(r,600))}}catch{}fresh=false}

/* screenshots are read on the phone */
let reader;const key=()=>conf?.omdb||'';
const err=e=>e?.code=='key'?'OMDb doesn’t accept your key. Check it in Settings, and that you clicked the link in their email.':e?.code=='limit'?'You’ve used today’s free OMDb lookups. Try again tomorrow.':'That didn’t work. Check your connection and try again.';
function ocr(){return reader||=(async()=>{const at=x=>new URL(x,import.meta.url).href,T=(await import('./ocr.js')).default;return T.createWorker('fra',1,{workerPath:at('ocr-worker.js'),corePath:at('ocr-core.js'),langPath:at('.').replace(/\/$/,''),workerBlobURL:false})})().catch(e=>{reader=null;throw e})}
async function readText(f){const w=await ocr(),b=await createImageBitmap(f),c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true}),k=1000/b.width;await w.setParameters({tessedit_pageseg_mode:'11'});let first='';
 for(const[part,flip]of[[.62,1],[1,1],[1,0]]){c.width=1000;c.height=Math.round(b.height*k*part);g.drawImage(b,0,0,1000,b.height*k);const d=g.getImageData(0,0,c.width,c.height),p=d.data;
  for(let i=0;i<p.length;i+=4){let v=.299*p[i]+.587*p[i+1]+.114*p[i+2];if(flip)v=255-v;p[i]=p[i+1]=p[i+2]=(v-128)*1.6+128}g.putImageData(d,0,0);
  const t=(await w.recognize(c)).data.text;first||=t;if(parse(t).length){b.close();return t}}
 b.close();return first}
const say=m=>$('st').textContent=m;
let shots=[];
function result(t,note,acts=[],img){const e=document.createElement('div'),set=(t,note,acts=[])=>{e.innerHTML=`<div>${img&&!pic(t)?`<img class="art" src="${img}" alt="">`:art(t)}</div><div><b>${esc(t.title)}</b><br><span class="small soft">${esc(note)}</span></div><div class="acts"></div>`;for(const[l,f]of acts){const b=document.createElement('button');b.textContent=l;b.onclick=()=>f(set,b);e.lastChild.append(b)}};set(t,note,acts);$('res').append(e)}
const change=id=>['Change',()=>{const t=all.find(x=>x.id==id||x.src==id);t?t.feed?openShow(t):details(t):toast('It’s no longer on your list')}];
const anyway=x=>['Add anyway',async(set,b)=>{b.disabled=true;const id=await store(x);if(id)set(x,'Added',[change(id)]);else b.disabled=false}];
const findIt=(t,img)=>['Find it',set=>fix((t.id&&all.find(x=>x.id==t.id))||t,{img,done:(x,id)=>set(x,x.rating?'Added, IMDb '+x.rating:'Added',[change(id)]),drop:()=>set(t,'Not added')})];
async function store(t){const n={...t,id:newId(t,i=>all.some(x=>x.id==i)),where:t.where||'',status:'want',added:Date.now()};delete n.fix;if(n.kind=='series'){n.s=n.s||1;n.e=n.e||1}return await save(n)&&n.id}
async function run(files,text){
 if(busy)return;if(!conf)return settings();if(!ready){say('Your list hasn’t loaded yet. Try again in a moment.');return}
 busy={};$('stop').hidden=false;$('go').disabled=$('files').disabled=true;$('res').innerHTML='';shots.forEach(URL.revokeObjectURL);shots=[];let got=[],n=0,miss=0,warn='';
 try{
  for(let i=0;i<files.length&&!busy.off;i++){say(files.length==1?'Reading your screenshot…':`Reading screenshot ${i+1} of ${files.length}…`);let t=[];try{t=parse(await readText(files[i]))}catch(e){console.error(e)}const img=URL.createObjectURL(files[i]);shots.push(img);if(t.length)got.push(...t.map(x=>({...x,img})));else{miss++;result({title:'No title found'},'In this screenshot',[findIt({title:''},img)],img)}}
  if(text){const p=parse(text);got.push(...p.length?p:text.split('\n').map(x=>x.trim()).filter(x=>x&&x.length<90).slice(0,25).map(title=>({title,original:'',year:null,kind:tab=='s'?'series':'movie',any:true})))}
  const min=+(list.settings.min??6);
  for(let i=0;i<got.length&&!busy.off;i++){const{any,img,...t}=got[i];say(`Looking up ${i+1} of ${got.length}…`);let c=null;
   if(!warn||t.kind=='series')try{c=await info(t,key());if(!c&&any)c=await info({...t,kind:t.kind=='movie'?'series':'movie'},key())}catch(e){warn=' '+err(e)}
   const x=merge({genres:[],summary:'',poster:'',...t,verified:!!t.rating},c,true);if(any&&c)x.title=c.title;if(!x.title){miss++;result({title:'Page not found'},t.imdb||'',[findIt({title:t.imdb||''})]);continue}
   const old=find(x);if(old){if(x.rating&&old.kind=='movie'&&!old.feed&&(!old.verified||old.rating!=x.rating)){await save({...old,rating:x.rating,verified:true});result(old,'Already on your list, rating updated to '+x.rating)}else result(old,'Already on your list')}
   else if(x.kind=='movie'&&x.rating&&x.rating<min&&!t.imdb)result(x,`IMDb ${x.rating}, below your minimum`,[anyway(x)],img);
   else if(any&&!c)result(x,key()||x.kind=='series'?'Not found, check the spelling':'Not looked up: no OMDb key yet',key()?[findIt(t)]:[anyway(x)]);
   else{const id=await store(x);if(id){n++;const none=!c&&key();result(x,none?'Added, but not found on IMDb':x.kind=='series'?'Added':x.rating?'Added, IMDb '+x.rating:'Added without a rating',[none?findIt({...x,id},img):change(id)],img)}}}
  say((busy.off?'Stopped. ':'')+(n?`Added ${n}.`:'Nothing new added.')+(miss?` No title found in ${miss}: tap “Find it”.`:'')+(warn||(got.length&&!key()?' Add your OMDb key in Settings to get IMDb ratings.':'')));$('txt').value='';
 }catch(e){say(err(e))}
 busy=null;$('stop').hidden=true;$('go').disabled=$('files').disabled=false;$('files').value='';draw()}
async function resync(force){const was=checked;$('refresh').disabled=true;try{await flush();await gh('/dispatches',{method:'POST',body:JSON.stringify({event_type:'sync',client_payload:{force:force===true}})});$('sNote').textContent='Syncing. This takes a minute or two.';for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,12000));const s=await gh('/contents/shows.json',{},1).catch(()=>null);if(s&&(s.checked||s.synced)!=was){shows(s);use();break}}if(checked==was)$('sNote').textContent='The sync hasn’t finished. Look at the Actions tab of your private repository.'}catch{$('sNote').textContent='The sync couldn’t be started. Check your connection.'}$('refresh').disabled=false}

/* a new OMDb key: replace the approximate ratings */
async function rerate(){const l=ms().filter(t=>!t.verified&&t.status!='watched');let n=0;for(const t of l)try{const r=await info(t,key()),c=all.find(x=>x.id==t.id);if(r?.rating&&c&&await save(merge(c,r,true)))n++}catch(e){toast(err(e));return}if(n)toast(n==1?'Updated 1 IMDb rating':`Updated ${n} IMDb ratings`)}

/* another person: their list is created here, their phone gets a code that holds the address, the keys and their name */
const pack=c=>'WL1-'+b64(JSON.stringify(c)),unpack=s=>{try{const c=JSON.parse(un64(s.match(/WL1-([A-Za-z0-9+\/=]{20,})/)[1]));return/^[\w.-]+\/[\w.-]+$/.test(c.repo)&&c.token&&(c.who===undefined||WHO.test(c.who))?c:null}catch{return null}};
const slug=n=>n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)||[...n].map(c=>c.codePointAt(0).toString(36)).join('').slice(0,30);
async function person(){const n=$('cN').value.trim().slice(0,40),who=n&&slug(n),say=m=>{if($('cPm'))$('cPm').textContent=m};if(!who||!WHO.test(who)){$('cN').focus();return}
 $('cP').disabled=true;say('Creating the list…');
 try{const p=`/contents/people/${who}/list.json`,old=await gh(p).catch(e=>{if(e.status==404)return null;throw e});let first=0;
  if(!old){const q='/contents/people/starter.json',s=await gh(q).catch(e=>{if(e.status==404)return null;throw e}),titles=s?JSON.parse(un64(s.content)).titles||{}:{};first=Object.keys(titles).length;   // titles prepared for this person: used once
   await gh(p,{method:'PUT',body:JSON.stringify({message:'new list [skip ci]',content:b64(JSON.stringify({name:n,titles,settings:{min:6},inbox:[]},null,1))})});
   if(s)await gh(q,{method:'DELETE',body:JSON.stringify({message:'starter used [skip ci]',sha:s.sha})}).catch(()=>{})}
  const code=pack({repo:conf.repo,token:conf.token,omdb:key(),who,name:n});if(!$('cPr'))return;say(old?`${n}’s list was already there. This code opens it again.`:`${n}’s list is ready${first?`, with ${first} titles in it`:''}.`);$('cPr').hidden=false;
  $('cPs').onclick=async()=>{if(navigator.share)try{await navigator.share({text:code});return}catch(e){if(e.name=='AbortError')return}navigator.clipboard?.writeText(code).then(()=>toast('Code copied'))};
  $('cPc').onclick=()=>navigator.clipboard?.writeText(code).then(()=>toast('Code copied'))}
 catch(e){say(e.status==401||e.status==403?'GitHub refused. Check your token.':'That didn’t work. Check your connection and try again.')}if($('cP'))$('cP').disabled=false}

// the same code for this phone's own list. Changes still waiting here are sent first: the new icon wouldn't have them
async function myCode(){const say=m=>{if($('cMyM'))$('cMyM').textContent=m};if(waiting()){say('Sending your last changes first…');await flush();return say(waiting()?'Your last changes aren’t saved online yet. Check your connection, then try again.':'Your last changes are saved. Tap once more to copy the code.')}
 try{await navigator.clipboard.writeText(pack(conf));say('Code copied.')}catch{say('The code couldn’t be copied. Try again.')}}

/* settings */
function settings(){
 const guess=location.hostname.endsWith('.github.io')?location.hostname.split('.')[0]+'/watchlist-data':'',repo=conf?.repo||guess,copy=(l,v)=>`<br><code>${esc(v)}</code> <button data-copy="${esc(v)}">Copy ${l}</button>`;
 $('cB').innerHTML=`<div class="top"><h2>${conf?'Settings':'Connect your list'}</h2><button data-x>Close</button></div>${conf?.who?`<p class="soft">${esc(conf.name)}’s list</p>`:''}
 ${!conf&&navigator.standalone===false?'<p class="note small">First add this page to your Home Screen (Share, then Add to Home Screen) and open it from there. Safari and the icon don’t share what they save.</p>':''}
 ${conf?'':'<label for="cC">Setup code, if you have one<input id="cC" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="WL1-…"></label><p class="small soft">No code? Fill in the rest.</p>'}
 <label for="cR">Private repository<input id="cR" value="${esc(repo)}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
 <label for="cT">GitHub token<input id="cT" type="password" autocomplete="off" placeholder="${conf?'Saved on this phone':'github_pat_…'}"></label>
 ${conf?'':'<p class="small soft"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Create a token on GitHub</a> for this repository only, with Contents set to “Read and write”.</p>'}
 <label for="cO">OMDb key, for IMDb ratings<input id="cO" type="password" autocomplete="off" placeholder="${key()?'Saved on this phone':'8 characters, you can add it later'}"></label>
 <button class="hot" id="cS">${conf?'Save':'Connect'}</button><p id="cM" role="status" class="small"></p>
 ${conf&&!conf.who?`<details><summary>Add another person</summary><p class="small" style="margin:8px 0 12px">They use the same app on their own phone, with their own movies, series and ratings. What one of you adds or watches changes nothing for the other.</p><label for="cN">Their first name<input id="cN" autocomplete="off"></label><button id="cP" style="margin-top:12px">Create their list</button><p id="cPm" role="status" class="small" style="margin:12px 0"></p><div id="cPr" hidden><ol class="small"><li>On their phone, open <code>${esc(location.host+location.pathname)}</code> in Safari (Chrome on Android), tap Share, then Add to Home Screen.</li><li>Send them the setup code:<div class="row" style="margin-top:8px"><button class="hot" id="cPs">Send the code</button><button id="cPc">Copy it</button></div></li><li>They open the app from its new icon and paste the code in “Setup code”.</li></ol><p class="small soft" style="margin-top:12px">The code is a key to this repository, your own list included. Send it to nobody else, and delete the message afterwards. New phone? Type the same name again to get the code back.</p></div></details>`:''}
 ${conf?`<details><summary>New icon or new phone</summary><p class="small" style="margin:8px 0 12px">A new Home Screen icon starts empty. This code brings your list and your keys back.</p><ol class="small"><li><button class="hot" id="cMy">Copy my setup code</button><p id="cMyM" role="status" style="margin:8px 0 0"></p></li><li>Open <code>${esc(location.host+location.pathname)}</code> in Safari, tap Share, then Add to Home Screen.</li><li>Open the app from the new icon and paste the code in “Setup code”.</li><li>Only when your list shows there, delete the old icon.</li></ol><p class="small soft" style="margin-top:12px">The code is a key to your list. Don’t send it to anyone.</p></details>
 <details><summary>Your data</summary><p class="small" style="margin:8px 0 12px">Everything is kept in your private repository, with a copy on this phone: movies, scores, descriptions, posters, series and every episode you’ve watched. It stays yours if IMDb, TVmaze${conf.who?'':' or MyEpisodes'} close. The folder <code>archive</code> there also has lists you can open in Excel.</p><div class="row"><button data-backup>Save a backup file</button><a class="btn" href="https://github.com/${esc(conf.repo)}/tree/main/${conf.who?`people/${conf.who}/`:''}archive" target="_blank" rel="noopener">Open the archive</a></div></details>
 <details><summary>Add from the Share button</summary><p class="small" style="margin:8px 0 12px">Makes “Add to watchlist” appear when you tap Share in IMDb. Five minutes, once.</p><ol class="small"><li>Open the Shortcuts app, tap +, and name it “Add to watchlist”.</li><li>Open its info (i) and turn on “Show in Share Sheet”. In the first block, “Receive”, keep only URLs and Text.</li><li>Add the action “Get Contents of URL” with this address:${copy('address',`https://api.github.com/repos/${conf.repo}/dispatches`)}</li><li>Open its options. Set Method to POST.</li><li>Under Headers add <code>Authorization</code>, with this value:<br><code>Bearer ••••••••</code> <button data-copytoken>Copy value with your token</button></li><li>Set Request Body to JSON and add a Text field: <code>event_type</code>, with the value <code>add</code>.</li><li>Add a Dictionary field: <code>client_payload</code>. Inside it add a Text field: <code>text</code>, and choose the variable “Shortcut Input” as its value.${conf.who?` Then add a second Text field: <code>who</code>, with the value <code>${conf.who}</code>.`:''}</li><li>Don’t share this shortcut with anyone: it holds your token.</li></ol><p class="small" style="margin-top:12px"><b>For screenshots:</b> duplicate it, receive Images instead, add “Extract Text from Image” first, and use its result as the value of <code>text</code>.</p></details><p class="small soft"><img src="tmdb.svg" alt="TMDB" style="height:14px;width:auto;vertical-align:middle"> Streaming services in France: JustWatch, through TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>`:''}`;
 const C=$('c');if(!C.open)C.showModal();
 if($('cMy'))$('cMy').onclick=myCode;if($('cP'))$('cP').onclick=person;if($('cC'))$('cC').oninput=()=>{if(unpack($('cC').value))$('cS').click()};
 $('cS').onclick=async()=>{const code=$('cC')?.value.trim(),c=code&&unpack(code);if(code&&!c){$('cM').textContent='That setup code isn’t complete. Copy the whole message again.';return}
  const r=c?c.repo:$('cR').value.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,''),t=c?c.token:$('cT').value.trim()||conf?.token,o=c?c.omdb||'':$('cO').value.trim(),old=conf,me=c||conf;if(!/^[\w.-]+\/[\w.-]+$/.test(r)||!t){$('cM').textContent='Fill in the repository and the token.';return}
  $('cS').disabled=true;$('cM').textContent='Checking…';conf={repo:r,token:t,omdb:o||old?.omdb||'',...(me?.who?{who:me.who,name:String(me.name||'').slice(0,40)}:{})};
  try{const j=await gh(home()+'list.json');JSON.parse(un64(j.content));if(o){if(!/^[0-9a-z]{6,12}$/i.test(o))throw{code:'key'};await info({kind:'movie',title:'Heat',year:1995},o)}
   K('conf',conf);if(old?.repo!=r||old?.who!=conf.who){list=null;pics={}}await load();C.close();toast(old?'Settings saved':'Connected');if(o)rerate()}
  catch(e){conf=old;$('cS').disabled=false;$('cM').textContent=e.code?err(e):e.status==401?'GitHub doesn’t recognise that token.':e.status==404||e.status==403?'That token can’t open this repository. Check the name, and that the token has access to it.':'That didn’t work. Check your connection.'}}}

/* own copies */
const asked=new Set;
document.addEventListener('error',async e=>{const i=e.target,id=i.dataset?.p;if(i.tagName!='IMG'||!id||!conf||!navigator.onLine)return;if(kept[id]){if(i.getAttribute('src')!=kept[id])i.src=kept[id];return}if(asked.has(id))return;asked.add(id);
 try{const r=await fetch(`https://api.github.com/repos/${conf.repo}${home()}archive/posters/${encodeURIComponent(id)}.jpg`,{headers:{Authorization:'Bearer '+conf.token,Accept:'application/vnd.github.raw+json'}});if(!r.ok)return;const b=await r.blob();kept[id]=URL.createObjectURL(b.slice(0,b.size,'image/jpeg'));for(const x of document.querySelectorAll('img[data-p]'))if(x.dataset.p==id)x.src=kept[id]}catch{asked.delete(id)}},true);
async function backup(){const f=new File([JSON.stringify({saved:new Date().toISOString(),list,tickets:wallet.tickets,shows:J('shows',null),posters:pics},null,1)],'watchlist-'+today()+'.json',{type:'application/json'});
 try{if(navigator.canShare?.({files:[f]})){await navigator.share({files:[f]});return}}catch(e){if(e.name=='AbortError')return}
 const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}

/* events */
document.addEventListener('click',e=>{const g=k=>e.target.closest(`[data-${k}]`),by=k=>all.find(t=>t.id==g(k).dataset[k]);
 if(g('set'))settings();else if(g('svcs'))svcList();else if(g('svc')){const s=g('svc').dataset.svc;setSvc(mySvc.includes(s)?mySvc.filter(x=>x!=s):[...mySvc,s])}else if(g('copy'))navigator.clipboard?.writeText(g('copy').dataset.copy).then(()=>toast('Copied'));else if(g('backup'))backup();else if(g('copytoken'))navigator.clipboard?.writeText('Bearer '+conf.token).then(()=>toast('Copied. Paste it in the shortcut only.'));else if(g('drop'))queue('i',g('drop').dataset.drop,1);else if(g('keep')){const x=list.inbox.find(i=>i.id==g('keep').dataset.keep);if(x){if(!find(x.item))store(x.item);queue('i',x.id,1);toast('Added '+x.item.title)}}else if(g('fixall'))fixAll();else if(g('find')){const x=list.inbox.find(i=>i.id==g('find').dataset.find);if(x)fix({title:''},{text:x.text,done:()=>queue('i',x.id,1),drop:()=>queue('i',x.id,1)})}else if(g('x'))e.target.closest('dialog').close();else if(g('film'))filmPage(g('film').dataset.film);else if(g('want')){const k=g('want').dataset.want;keep(`[data-film="${CSS.escape(k)}"]`,()=>want(k))}else if(g('add'))openAdd();else if(g('next')){skip++;drawPick()}else if(g('seen')){const t=by('seen');if(t)seen(t)}else if(g('step')||g('season')){const k=g('step')?'step':'season',t=by(k);if(t){touched=true;keep(`[data-open="${CSS.escape(t.id)}"]`,()=>k=='step'?step(t):season(t,nx(t).s))}}else if(g('open')){const t=by('open');if(t)t.kind=='series'?openShow(t):details(t,false)}
 else if(g('back'))history.state?.show?history.back():closeShow();else if(pg&&cur()){const t=cur(),flip=(o,k)=>o.has(k)?o.delete(k):o.add(k),d=k=>g(k).dataset[k];
  if(g('sea')){flip(pg.open,+d('sea'));keep(`[data-sea="${+d('sea')}"]`,drawPage)}else if(g('txt')){flip(pg.text,d('txt'));keep(`[data-txt="${d('txt')}"]`,drawPage)}
  else if(g('ep')){const k=d('ep'),[s,e]=k.split('-').map(Number),on=!isSeen(t,s,e);touched=true;keep(`[data-ep="${k}"]`,()=>tick(t,[[s,e]],on,`${name(s,e)} ${on?'watched':'not watched'}`))}
  else if(g('all')){const s=+d('all');touched=true;keep(g('all').dataset.n!=null?'[data-pstep]':`[data-sea="${s}"]`,()=>season(t,s))}else if(g('pstep')){touched=true;keep('[data-pstep]',()=>step(t))}
  else if(g('edit'))details(t,false);else if(g('hide')){history.back();del(t)}}});
addEventListener('popstate',closeShow);
$('duo').addEventListener('click',duoClick);$('duo').addEventListener('change',e=>{const k=e.target.dataset.duo;if(!k)return;duo[k]=e.target.value;duo.more=6;duo.at={};saveDuo();drawDuo()});
const cineTab=v=>{duo.on=v=='d';tkOn=v=='k';drawDuo();drawTickets();if(duo.on)loadOthers();if(tkOn)loadTickets()};$('cF').onclick=()=>cineTab('f');$('cD').onclick=()=>cineTab('d');$('cT2').onclick=()=>cineTab('k');
function openAdd(){if(!conf)return settings();$('min').value=String(list?.settings?.min??6);if(!busy){say('');$('res').innerHTML=''}$('a').showModal()}
$('add').onclick=()=>openAdd();$('sq').oninput=drawShows;$('tM').onclick=()=>go('m');$('tS').onclick=()=>go('s');$('tC').onclick=()=>go('c');
$('files').onchange=e=>{const f=[...e.target.files];if(f.length)run(f,'')};
$('go').onclick=()=>{const t=$('txt').value.trim();t?run([],t):$('txt').focus()};
$('stop').onclick=()=>{if(busy)busy.off=true};$('hand').onclick=()=>{$('a').close();details({kind:tab=='s'?'series':'movie',title:''},true)};
$('refresh').onclick=()=>resync();$('accept').onclick=()=>{$('accept').hidden=true;resync(true)};
$('wX').onclick=()=>setSvc([]);for(const i of['fTime','fGenre'])$(i).onchange=()=>{skip=0;drawPick()};
$('q').oninput=$('sort').onchange=drawWall;
for(const[i,v]of[['sWant','want'],['sSeen','seen']])$(i).onclick=()=>{view=v;$('sWant').setAttribute('aria-pressed',v=='want');$('sSeen').setAttribute('aria-pressed',v=='seen');drawWall()};
$('min').onchange=e=>queue('s','min',+e.target.value,true);
/* start: what this phone last saw first, then the latest */
pics=J('pics',{});if(list)list=apply(list);const s0=J('shows',null);if(s0)shows(s0);
if(!conf)failed='Connect your list to get started.';if(list&&conf)use();else draw();
if(conf)load();else settings();
let last=Date.now();document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else if(Date.now()-last>60000){last=Date.now();if(!pg)touched=false;load()}});addEventListener('online',load);
/* a new version: looked for when the app opens or comes back, and loaded at once unless something is open or being typed */
const version=+(import.meta.url.match(/v=(\d+)/)||[])[1]||0;let looked=0;
async function update(){if(!version||document.hidden||Date.now()-looked<15000)return;looked=Date.now();try{const r=await fetch('./',{cache:'no-cache'}),v=r.ok?+((await r.text()).match(/app\.js\?v=(\d+)/)||[])[1]:0;if(!(v>version))return;
 if(busy||pg||document.querySelector('dialog[open]')||[...document.querySelectorAll('input:not([type=date]):not([type=file]),textarea')].some(x=>x.value.trim()&&(x.offsetParent||x.id=='tkC'||x.id=='txt'))||sessionStorage.getItem('wl-new')==v){looked=0;return}
 sessionStorage.setItem('wl-new',v);location.reload()}catch{}}
update();document.addEventListener('visibilitychange',update);
if('serviceWorker'in navigator&&location.protocol=='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
