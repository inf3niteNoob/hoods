// Hoods HQ app: talks to Supabase. Setup lives in supabase-setup.sql.
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const box='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10"/></svg>';
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){return null}};
const status=t=>{$('status').hidden=!t;$('status').textContent=t||''};
const when=t=>{const d=new Date(t),n=new Date();const s=(n-d)/1000;if(s<60)return'just now';if(s<3600)return Math.floor(s/60)+' min ago';if(d.toDateString()===n.toDateString())return'today '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});return d.toLocaleDateString([],{month:'short',day:'numeric'})};

const CFG=window.HOODS_CONFIG||{};
let sb=null,token=ls('hoodsToken'),who=null,amAdmin=false;
let items=[],msgs=[],ledger=[],roster=[],pfps={},codes={};
let mul=1.5,addv=0.5,cur='₾';
const mk=()=>window.supabase.createClient(CFG.url,CFG.anonKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:token?{'x-hoods-token':token}:{}}});

const money=v=>esc(cur)+esc((Math.round(v*100)/100).toFixed(2));
const sellOf=v=>Math.round((v*mul+addv)*100)/100;
const mine=x=>who&&x.emp===who;
const nm=x=>{const n=x.emp||'A Hood';return n===who?'You':n};
const isAdm=()=>!!who&&amAdmin;
const isBoss=isAdm;

// avatars
const AVC=[['#FFC21A','#111'],['#FF7A1A','#111'],['#111','#fff'],['#fff','#111']];
function av(n,size){
  const s=size||36,u=pfps[n];
  if(u&&/^https:\/\//.test(u))return '<span class="av" style="--s:'+s+'px"><img src="'+esc(u)+'" alt=""></span>';
  let h=0;for(const ch of String(n||'?'))h=(h*31+ch.charCodeAt(0))>>>0;const [bg,fg]=AVC[h%AVC.length];
  return '<span class="av" style="--s:'+s+'px;background:'+bg+';color:'+fg+'" aria-hidden="true">'+esc(String(n||'?').trim().charAt(0).toUpperCase())+'</span>';
}
function renderMe(){$('acctAv').innerHTML=av(who||'?',38);$('acctNm').textContent=who||'Account';$('myAv').innerHTML=av(who,84);$('pfpRm').hidden=!(who&&pfps[who])}
function updBoss(){$('tBoss').hidden=!isAdm();if(!isAdm()&&!$('vBoss').hidden)tab('home');$('boss').hidden=!isBoss();renderMoney();renderCodes()}

// tabs
const TABS={home:['tHome','vHome'],stash:['tStash','vStash'],money:['tMoney','vMoney'],chat:['tChat','vChat'],settings:['acctBtn','vSet'],boss:['tBoss','vBoss']};
function tab(w){if(!TABS[w])w='home';for(const k in TABS){$(TABS[k][0]).setAttribute('aria-selected',k===w);$(TABS[k][1]).hidden=k!==w}if(w==='chat')$('msgs').scrollTop=1e9;ls('hoodsTab',w)}
$('tStash').onclick=()=>tab('stash');$('tChat').onclick=()=>tab('chat');$('acctBtn').onclick=()=>tab('settings');$('tBoss').onclick=()=>tab('boss');$('tMoney').onclick=()=>tab('money');$('tHome').onclick=()=>tab('home');
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g)tab(g.dataset.go)});
tab(ls('hoodsTab')||'home');

// theme + sound
function setTheme(v){if(v)document.documentElement.dataset.theme=v;else delete document.documentElement.dataset.theme;for(const b of $('theme').children)b.setAttribute('aria-pressed',b.dataset.v===v);ls('hoodsTheme',v)}
$('theme').onclick=e=>{const b=e.target.closest('button');if(b)setTheme(b.dataset.v)};
setTheme(ls('hoodsTheme')||'');
$('snd').checked=ls('hoodsSnd')==='1';
let actx=null;
function beep(){try{actx=actx||new AudioContext();actx.resume();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=880;g.gain.setValueAtTime(.15,actx.currentTime);g.gain.exponentialRampToValueAtTime(.001,actx.currentTime+.25);o.connect(g).connect(actx.destination);o.start();o.stop(actx.currentTime+.25)}catch(e){}}
$('snd').onchange=()=>{ls('hoodsSnd',$('snd').checked?'1':'0');if($('snd').checked)beep()};

// ---------- data ----------
const T=x=>x?new Date(x).getTime():0;
const mapItem=r=>({id:r.id,name:r.name,price:r.price==null?null:+r.price,desc:r.descr||'',photo:r.photo,emp:r.emp,at:T(r.at),pricedBy:r.priced_by,sold:r.sold,soldFor:r.sold_for==null?0:+r.sold_for,soldBy:r.sold_by,soldAt:T(r.sold_at)});
let loading=false;
async function refresh(){
  if(!sb||!who||loading)return;loading=true;
  try{
    const [it,mo,ch,pf,co,tm]=await Promise.all([
      sb.from('items').select('*').order('at',{ascending:false}).limit(1000),
      sb.from('money').select('*').order('at',{ascending:false}).limit(1000),
      sb.from('chat').select('*').order('at',{ascending:false}).limit(150),
      sb.from('pfps').select('emp,url'),
      sb.from('company').select('*').eq('id',1).maybeSingle(),
      sb.rpc('hoods_team')]);
    if(it.error)throw it.error;
    items=(it.data||[]).map(mapItem);
    ledger=(mo.data||[]).map(r=>({id:r.id,amt:+r.amt,note:r.note,kind:r.kind,emp:r.emp,at:T(r.at)}));
    const prev=msgs.length?msgs[msgs.length-1].id:null;
    msgs=(ch.data||[]).map(r=>({id:r.id,text:r.body,emp:r.emp,at:T(r.at)})).reverse();
    const last=msgs[msgs.length-1];if(prev&&last&&last.id!==prev&&!mine(last)&&$('snd').checked)beep();
    pfps={};for(const r of pf.data||[])pfps[r.emp]=r.url;
    if(co.data){cur=co.data.currency||'₾';mul=+co.data.mul;addv=+co.data.plus}
    roster=(tm.data||[]).map(r=>({name:r.name,admin:r.admin}));
    const meRow=roster.find(p=>p.name===who);
    if(!meRow){return signOut('You were removed from the team.')}
    amAdmin=meRow.admin;
    if(document.activeElement!==$('mulIn'))$('mulIn').value=mul;if(document.activeElement!==$('addIn'))$('addIn').value=addv;
    $('curSign').textContent=cur;if(document.activeElement!==$('curIn'))$('curIn').value=cur;
    status('');
    if(isAdm())await loadCodes();
    renderMe();updBoss();if(!editing)render();renderChat();
  }catch(e){status('Can\'t reach Hoods HQ right now. Check your internet.')}
  finally{loading=false}
}
async function loadCodes(){const r=await sb.rpc('hoods_codes');if(!r.error){codes={};for(const x of r.data||[])codes[x.name]=x.code}}

// ---------- sign in ----------
function showLock(msg){$('lock').hidden=false;$('lockMsg').textContent=msg||'Type your Hoods code to get in.'}
async function signIn(){
  sb=mk();
  if(!token){showLock();return}
  const r=await sb.rpc('hoods_whoami');
  if(r.error){showLock('Can\'t reach Hoods HQ right now. Check your internet and reload.');return}
  if(!r.data){token=null;ls('hoodsToken',null);sb=mk();showLock();return}
  who=r.data.name;amAdmin=r.data.admin;$('whoName').textContent=who;$('lock').hidden=true;
  await refresh();
}
async function signOut(msg){
  try{if(sb&&token)await sb.rpc('hoods_logout')}catch(e){}
  token=null;ls('hoodsToken',null);who=null;amAdmin=false;items=[];msgs=[];ledger=[];codes={};sb=mk();
  showLock(msg);render();renderChat();renderMoney();
}
$('lockF').onsubmit=async e=>{
  e.preventDefault();const c=$('codeIn').value.trim();if(!c||!sb)return;
  $('codeGo').disabled=true;$('lockErr').textContent='';
  const r=await sb.rpc('hoods_login',{p_code:c});
  $('codeGo').disabled=false;
  if(r.error){$('lockErr').textContent='Can\'t reach Hoods HQ. Check your internet.';return}
  if(!r.data){$('lockErr').textContent='That code doesn\'t match. Check with Andria.';return}
  token=r.data.token;ls('hoodsToken',token);$('codeIn').value='';await signIn();
};
$('logout').onclick=()=>{signOut();$('codeIn').focus()};

// ---------- stash ----------
let editing=null,needOnly=false;
function render(){
  const q=$('q').value.trim().toLowerCase();
  const adm=isAdm(),unk=items.filter(i=>i.price==null&&!i.sold).length;
  $('needBtn').hidden=!adm||(!unk&&!needOnly);$('needBtn').textContent='Needs a price ('+unk+')';$('needBtn').setAttribute('aria-pressed',needOnly);
  const list=items.filter(i=>(!q||(i.name+' '+(i.desc||'')).toLowerCase().includes(q))&&(!needOnly||!adm||i.price==null));
  $('empty').hidden=items.length>0;
  $('grid').innerHTML=list.map(i=>{
    let price=i.price==null?'<span class="tag found">Found it! Price: ?</span>':'<span class="tag">Item price '+money(i.price)+'</span>';
    if(adm&&editing===i.id)price='<form class="pf" data-id="'+esc(i.id)+'"><input type="number" inputmode="decimal" min="0" step="0.01" placeholder="'+esc(cur)+'0.00" aria-label="Price" value="'+(i.price==null?'':esc(i.price))+'"><button class="pbtn" style="margin:0">Save</button><button class="pbtn" type="button" data-cancel="1" style="margin:0">Cancel</button></form><div class="sell pv">'+(i.price==null?'':'Sell for <b>'+money(sellOf(i.price))+'</b>')+'</div>';
    else if(adm&&!i.sold)price='<div class="prow">'+price+'<button class="pbtn" data-price="'+esc(i.id)+'">'+(i.price==null?'Set price':'Change')+'</button></div>';
    if(i.price!=null&&editing!==i.id)price+='<div class="sell">Sell for <b>'+money(sellOf(i.price))+'</b></div>';
    if(i.pricedBy&&editing!==i.id)price+='<span class="priced">Price set by '+esc(i.pricedBy===who?'you':i.pricedBy)+'</span>';
    const ph=i.photo&&/^https:\/\//.test(i.photo)?'<img src="'+esc(i.photo)+'" alt="'+esc(i.name)+'" loading="lazy">':box;
    const canDel=mine(i)||isBoss();
    if(i.sold)price='<span class="soldtag">SOLD for '+money(i.soldFor)+'</span><span class="priced">Sold by '+esc(i.soldBy===who?'you':(i.soldBy||'someone'))+'</span>';
    else if(i.price!=null&&who&&editing!==i.id)price+='<button class="sbtn" data-sold="'+esc(i.id)+'">Sold!</button>';
    return '<article class="item'+(i.sold?' sold':'')+'"><div class="ph">'+ph+'</div><div class="body"><div class="name">'+esc(i.name)+'</div>'+price+
      (i.desc?'<p class="desc">'+esc(i.desc)+'</p>':'')+
      '<div class="who"><span>'+av(i.emp,26)+'Added by '+esc(nm(i))+' · '+esc(when(i.at))+'</span>'+(canDel?'<button class="del" data-id="'+esc(i.id)+'">Remove</button>':'')+'</div></div></article>';
  }).join('')+(items.length&&!list.length?'<p>No items match that search.</p>':'');
  renderHome();
}
$('q').oninput=render;
$('needBtn').onclick=()=>{needOnly=!needOnly;render()};
$('grid').addEventListener('input',e=>{const f=e.target.closest('.pf');if(!f)return;const v=e.target.value,pv=f.nextElementSibling;pv.innerHTML=(v===''||isNaN(+v))?'':'Sell for <b>'+money(sellOf(+v))+'</b>'});
$('grid').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.target.closest('.pf');if(!f||!isAdm())return;
  const v=f.querySelector('input').value.trim();if(v===''||isNaN(+v)||+v<0){f.querySelector('input').focus();return}
  const r=await sb.rpc('hoods_set_price',{p_id:f.dataset.id,p_price:+v});
  if(r.error)status('Could not save that price.');else{editing=null;await refresh()}
});
$('grid').onclick=async e=>{
  const pb=e.target.closest('[data-price]');if(pb){editing=pb.dataset.price;render();const inp=document.querySelector('.pf input');if(inp)inp.focus();return}
  if(e.target.closest('[data-cancel]')){editing=null;render();return}
  const sbn=e.target.closest('[data-sold]');
  if(sbn){
    const it=items.find(x=>x.id===sbn.dataset.sold);if(!it||it.sold)return;const v=sellOf(it.price);
    if(sbn.dataset.sure!=='1'){sbn.dataset.sure='1';sbn.textContent='Sold for '+cur+v.toFixed(2)+'? Tap again';setTimeout(()=>{if(sbn.isConnected){sbn.dataset.sure='';sbn.textContent='Sold!'}},4000);return}
    sbn.disabled=true;const r=await sb.rpc('hoods_sell',{p_id:it.id});if(r.error)status('Could not mark it sold.');await refresh();return}
  const b=e.target.closest('.del');if(!b)return;
  if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to remove';setTimeout(()=>{b.dataset.sure='';b.textContent='Remove'},3000);return}
  const r=await sb.from('items').delete().eq('id',b.dataset.id);if(r.error)status('Could not remove that item.');await refresh();
};

// add dialog
let dunno=false,photo=null;
function openAdd(){if(!who){showLock();return}$('addF').reset();dunno=false;photo=null;$('fDunno').setAttribute('aria-pressed','false');$('fPrice').disabled=false;$('fPrev').hidden=true;$('fErr').textContent='';$('fSell').textContent='';$('veil').classList.add('on');setTimeout(()=>$('fName').focus(),50)}
const closeAdd=()=>$('veil').classList.remove('on');
$('addBtn').onclick=openAdd;$('cancel').onclick=closeAdd;$('hAdd').onclick=()=>{tab('stash');openAdd()};
$('veil').onclick=e=>{if(e.target===$('veil'))closeAdd()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAdd()});
const fSell=()=>{const v=$('fPrice').value;$('fSell').textContent=dunno?'An admin will set the price later.':(v===''||isNaN(+v))?'':'Hoods sells it for '+cur+sellOf(+v).toFixed(2)};
$('fPrice').oninput=fSell;
$('fDunno').onclick=()=>{dunno=!dunno;$('fDunno').setAttribute('aria-pressed',dunno);$('fPrice').disabled=dunno;if(dunno)$('fPrice').value='';fSell()};
async function shrink(f,max,square){
  const bmp=await createImageBitmap(f);const c=document.createElement('canvas');
  if(square){const m=Math.min(bmp.width,bmp.height);c.width=c.height=max;c.getContext('2d').drawImage(bmp,(bmp.width-m)/2,(bmp.height-m)/2,m,m,0,0,max,max)}
  else{const k=Math.min(1,max/Math.max(bmp.width,bmp.height));c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height)}
  return await new Promise(r=>c.toBlob(r,'image/jpeg',.82));
}
async function upload(blob,folder){
  const path=folder+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)+'.jpg';
  const r=await sb.storage.from('hoods').upload(path,blob,{contentType:'image/jpeg'});
  if(r.error)throw r.error;
  return sb.storage.from('hoods').getPublicUrl(path).data.publicUrl;
}
$('fPhoto').onchange=async()=>{
  const f=$('fPhoto').files[0];if(!f)return;
  try{photo=await shrink(f,1000);$('fPrev').src=URL.createObjectURL(photo);$('fPrev').hidden=false}catch(e){photo=null;$('fErr').textContent='That photo didn\'t work. Try another one.'}
};
$('addF').onsubmit=async e=>{
  e.preventDefault();
  const name=$('fName').value.trim(),pv=$('fPrice').value.trim();
  if(!name){$('fErr').textContent='Give the item a name.';return}
  if(!dunno&&(pv===''||isNaN(+pv)||+pv<0)){$('fErr').textContent='Type the price, or tap "Don\'t know".';return}
  $('save').disabled=true;$('fErr').textContent='Saving...';
  try{
    const url=photo?await upload(photo,'items'):null;
    const r=await sb.from('items').insert({name,price:dunno?null:Math.round(+pv*100)/100,descr:$('fDesc').value.trim(),photo:url,emp:who});
    if(r.error)throw r.error;
    closeAdd();await refresh();
  }catch(err){$('fErr').textContent='Could not save. Check your internet and try again.'}
  $('save').disabled=false;
};

// ---------- money ----------
const balance=()=>Math.round(ledger.reduce((t,x)=>t+(+x.amt||0),0)*100)/100;
function renderMoney(){
  const b=balance();$('bal').textContent=(b<0?'-':'')+cur+Math.abs(b).toFixed(2);
  const sales=ledger.filter(x=>x.kind==='sale');$('balSub').textContent=sales.length?sales.length+' sale'+(sales.length>1?'s':'')+' so far':'';
  $('mAdmin').hidden=!isAdm();
  const per=+$('payAmt').value||0,n=roster.length,tot=Math.round(per*n*100)/100,left=Math.round((b-tot)*100)/100;
  $('payCalc').textContent=n+' people × '+cur+per.toFixed(2)+' = '+cur+tot.toFixed(2)+'. '+(left>=0?'Hoods will have '+cur+left.toFixed(2)+' left.':'Not enough money: '+cur+Math.abs(left).toFixed(2)+' short.');
  $('payBtn').disabled=!(per>0)||left<0;
  $('hist').innerHTML=ledger.length?ledger.map(x=>{const a=+x.amt||0;return '<li>'+av(x.emp||'?',30)+'<div class="t">'+esc(x.note||'')+'<small>'+esc(x.emp||'Someone')+' · '+esc(when(x.at))+'</small></div><span class="amt '+(a<0?'out':'in')+'">'+(a<0?'−':'+')+esc(cur)+Math.abs(a).toFixed(2)+'</span>'+(isBoss()?'<button class="del" data-mdel="'+esc(x.id)+'">Delete</button>':'')+'</li>'}).join(''):'<li>No money moves yet.</li>';
  renderHome();
}
async function addMoney(amt,note,kind){const r=await sb.from('money').insert({amt:Math.round(amt*100)/100,note:String(note).slice(0,120),kind,emp:who});if(r.error)throw r.error;await refresh()}
$('payAmt').oninput=renderMoney;
let dir=1;$('mvF').onclick=e=>{const b=e.target.closest('[data-dir]');if(b)dir=+b.dataset.dir};
$('mvF').onsubmit=async e=>{
  e.preventDefault();if(!isAdm())return;const a=+$('mvAmt').value,n=$('mvNote').value.trim();
  if(!(a>0)){$('mvOk').textContent='Type an amount.';return}if(!n){$('mvOk').textContent='Say what it was for.';return}
  try{await addMoney(dir*a,n,dir>0?'in':'out');$('mvAmt').value='';$('mvNote').value='';$('mvOk').textContent='Saved.'}catch(err){$('mvOk').textContent='Could not save.'}
};
$('payF').onsubmit=async e=>{
  e.preventDefault();if(!isAdm())return;const per=+$('payAmt').value,n=roster.length,b=$('payBtn');
  if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Pay '+n+' people '+cur+per.toFixed(2)+' each? Tap again';setTimeout(()=>{b.dataset.sure='';b.textContent='Pay everyone'},4000);return}
  b.dataset.sure='';b.textContent='Pay everyone';
  try{await addMoney(-per*n,'Paid '+n+' people '+cur+per.toFixed(2)+' each','pay');$('payOk').textContent='Done! Everyone got '+cur+per.toFixed(2)+'.'}catch(err){$('payOk').textContent='Could not save.'}
};
$('hist').onclick=async e=>{
  const b=e.target.closest('[data-mdel]');if(!b)return;
  if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Sure?';return}
  const r=await sb.from('money').delete().eq('id',b.dataset.mdel);if(r.error)status('Could not delete that.');await refresh();
};

// ---------- home ----------
let lbMode='money';
$('lbMode').onclick=e=>{const b=e.target.closest('button');if(!b)return;lbMode=b.dataset.v;for(const x of $('lbMode').children)x.setAttribute('aria-pressed',x===b);renderHome()};
function renderHome(){
  const h=new Date().getHours();$('hi').textContent=(h<12?'Good morning':h<18?'Hey':'Good evening')+(who?', '+who+'!':'!');
  const b=balance();$('hBal').textContent=(b<0?'-':'')+cur+Math.abs(b).toFixed(2);
  const per=+$('payAmt').value||2,goal=Math.round(per*roster.length*100)/100;
  $('hGoalBar').hidden=!(goal>0);
  if(goal>0){const pct=Math.max(0,Math.min(100,b/goal*100));$('hGoal').style.width=pct+'%';$('hGoalBar').setAttribute('aria-valuenow',Math.round(pct));
    $('hGoalT').textContent=b>=goal?'Payday ready! Everyone can get '+cur+per.toFixed(2)+'.':cur+(goal-b).toFixed(2)+' more until payday ('+cur+per.toFixed(2)+' each for '+roster.length+' people).'}
  else $('hGoalT').textContent='';
  const wk=Date.now()-7*864e5;
  $('kItems').textContent=items.filter(i=>!i.sold).length;$('kNeed').textContent=items.filter(i=>!i.sold&&i.price==null).length;$('kSold').textContent=items.filter(i=>i.sold&&i.soldAt>wk).length;
  const sc={};for(const p of roster)sc[p.name]=0;
  for(const i of items){if(lbMode==='added'&&i.emp)sc[i.emp]=(sc[i.emp]||0)+1;if(i.sold&&i.soldBy){if(lbMode==='sold')sc[i.soldBy]=(sc[i.soldBy]||0)+1;if(lbMode==='money')sc[i.soldBy]=(sc[i.soldBy]||0)+i.soldFor}}
  const rows=Object.entries(sc).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  $('lb').innerHTML=rows.some(r=>r[1]>0)?rows.slice(0,10).map((r,k)=>'<li><span class="rk'+(r[1]>0&&k<3?' r'+(k+1):'')+'">'+(k+1)+'</span>'+av(r[0],32)+'<span class="n">'+esc(r[0]===who?r[0]+' (you)':r[0])+'</span><span class="v">'+(lbMode==='money'?esc(cur)+r[1].toFixed(2):r[1])+'</span></li>').join(''):'<li>Nobody has '+(lbMode==='added'?'added':'sold')+' anything yet. Be the first!</li>';
  const ev=[];
  for(const i of items){ev.push({at:i.at,emp:i.emp,t:(i.pricedBy||i.price!=null?'added ':'found ')+i.name});if(i.sold)ev.push({at:i.soldAt,emp:i.soldBy,t:'sold '+i.name+' for '+cur+i.soldFor.toFixed(2)})}
  for(const x of ledger)if(x.kind!=='sale')ev.push({at:x.at,emp:x.emp,t:x.note+' ('+(x.amt<0?'−':'+')+cur+Math.abs(x.amt).toFixed(2)+')'});
  for(const m of msgs.slice(-3))ev.push({at:m.at,emp:m.emp,t:'said "'+String(m.text).slice(0,60)+'"'});
  ev.sort((a,b)=>b.at-a.at);
  $('feed').innerHTML=ev.length?ev.slice(0,7).map(e=>'<li>'+av(e.emp||'?',32)+'<div class="t"><b>'+esc(e.emp===who?'You':(e.emp||'Someone'))+'</b> '+esc(e.t)+'<small>'+esc(when(e.at))+'</small></div></li>').join(''):'<li>Nothing yet. Add the first item!</li>';
}

// ---------- chat ----------
function renderChat(){
  const bx=$('msgs'),stick=bx.scrollHeight-bx.scrollTop-bx.clientHeight<80;
  bx.innerHTML=msgs.length?msgs.map(m=>'<div class="mr'+(mine(m)?' me':'')+'">'+av(m.emp,34)+'<div class="m'+(mine(m)?' me':'')+'"><small>'+esc(nm(m))+' · '+esc(when(m.at))+'</small><p>'+esc(m.text)+'</p></div></div>').join(''):'<p class="opt">No messages yet. Say hi to the team!</p>';
  if(stick)bx.scrollTop=1e9;
  renderHome();
}
$('sendF').onsubmit=async e=>{
  e.preventDefault();const t=$('msgIn').value.trim();if(!t||!who)return;
  $('sendB').disabled=true;
  const r=await sb.from('chat').insert({body:t,emp:who});
  if(r.error)status('Message not sent. Check your internet.');else{$('msgIn').value='';await refresh()}
  $('sendB').disabled=false;$('msgIn').focus();
};

// ---------- my account ----------
$('pfpIn').onchange=async()=>{
  const f=$('pfpIn').files[0];$('pfpIn').value='';if(!f||!who)return;
  $('pfpOk').textContent='Uploading...';
  try{const url=await upload(await shrink(f,256,true),'pfps');const r=await sb.from('pfps').upsert({emp:who,url});if(r.error)throw r.error;$('pfpOk').textContent='Looking good!';await refresh()}
  catch(err){$('pfpOk').textContent='Could not upload that photo. Try another one.'}
};
$('pfpRm').onclick=async()=>{const r=await sb.from('pfps').delete().eq('emp',who);$('pfpOk').textContent=r.error?'Could not remove it.':'Photo removed.';await refresh()};
$('myCodeF').onsubmit=async e=>{
  e.preventDefault();if(!who)return;const ok=$('myCodeOk'),nc=$('newCode').value.trim();
  const r=await sb.rpc('hoods_change_code',{p_old:$('oldCode').value,p_new:nc});
  const m={wrong:'Your current code is wrong.',short:'Pick a new code with at least 4 letters or numbers.',taken:'That code is taken. Try another one.',ok:'Done! Your new code is '+nc+'.'};
  ok.textContent=r.error?'Could not save. Check your internet.':(m[r.data]||'Could not save.');
  if(r.data==='ok'){$('oldCode').value='';$('newCode').value='';if(isAdm())await refresh()}
};

// ---------- boss tools ----------
function renderCodes(){
  if(!isBoss())return;
  $('codeRows').innerHTML=roster.map(p=>'<tr><td>'+esc(p.name)+(p.admin?' <span class="opt">admin</span>':'')+'</td><td>'+esc(codes[p.name]||'?')+'</td><td>'+(p.name!==who?'<button class="mini" data-adm="'+esc(p.name)+'">'+(p.admin?'Remove admin':'Make admin')+'</button>':'')+'<button class="mini" data-new="'+esc(p.name)+'">New code</button>'+(p.name!==who?'<button class="mini" data-rm="'+esc(p.name)+'">Remove</button>':'')+'</td></tr>').join('');
}
$('codeRows').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const ok=$('codeOk');
  if(b.dataset.adm){const n=b.dataset.adm,p=roster.find(x=>x.name===n);const r=await sb.rpc('hoods_admin_set_admin',{p_name:n,p_val:!p.admin});ok.textContent=r.error?'Could not save.':n+(p.admin?' is no longer an admin.':' is now an admin.');return refresh()}
  if(b.dataset.rm){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Sure?';return}const r=await sb.rpc('hoods_admin_remove',{p_name:b.dataset.rm});ok.textContent=r.error?'Could not remove.':b.dataset.rm+' removed.';return refresh()}
  if(b.dataset.new){const r=await sb.rpc('hoods_admin_new_code',{p_name:b.dataset.new});ok.textContent=r.error?'Could not save.':b.dataset.new+'\'s new code is '+r.data+'.';return refresh()}
};
$('empF').onsubmit=async e=>{
  e.preventDefault();const n=$('empIn').value.trim().replace(/^./,x=>x.toUpperCase());if(!n)return;
  const r=await sb.rpc('hoods_admin_add',{p_name:n});
  $('codeOk').textContent=r.error?'Could not add.':(r.data?n+' added with code '+r.data+'.':n+' is already on the team.');
  if(r.data)$('empIn').value='';refresh();
};
async function saveCompany(patch,okEl,msg){const r=await sb.from('company').update(patch).eq('id',1);$(okEl).textContent=r.error?'Could not save.':msg;refresh()}
$('fxF').onsubmit=e=>{e.preventDefault();const m=+$('mulIn').value,a=+$('addIn').value;if(!(m>0)||isNaN(a)||a<0){$('fxOk').textContent='Use numbers like 1.5 and 0.5.';return}saveCompany({mul:m,plus:a},'fxOk','Saved. Selling prices updated.')};
$('curF').onsubmit=e=>{e.preventDefault();saveCompany({currency:$('curIn').value.trim()||'₾'},'curOk','Saved.')};
$('clrChat').onclick=async()=>{
  const b=$('clrChat');
  if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to delete every message';setTimeout(()=>{b.dataset.sure='';b.textContent='Clear all chat messages'},4000);return}
  b.disabled=true;const r=await sb.from('chat').delete().not('id','is',null);
  $('clrOk').textContent=r.error?'Could not clear the chat.':'Chat cleared.';b.disabled=false;b.dataset.sure='';b.textContent='Clear all chat messages';refresh();
};

// ---------- start ----------
render();renderChat();renderMoney();
if(!window.supabase||!CFG.url||/PASTE/.test(CFG.url)){showLock('Hoods HQ isn\'t set up yet. Ask Andria.')}
else{signIn();setInterval(()=>{if(document.visibilityState==='visible')refresh()},5000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh()})}
setInterval(()=>{render();renderChat()},60000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
