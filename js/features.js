/* ExpiryAI – new features
   1) AI Expiry Risk Score
   2) Dynamic Discount + Unsold Stock Prediction
   3) Smart Food Rescue Donation
   Uses helpers from app.js: $, P, days, risk, esc, tbl, tag, save, render
*/
let CFG=Object.assign({elast:3,maxDisc:60,donDays:2},JSON.parse(localStorage.getItem('cfg')||'{}'));
let NGO=JSON.parse(localStorage.getItem('ngos')||'[]'),DLOG=JSON.parse(localStorage.getItem('dlog')||'[]');
const saveCfg=()=>localStorage.setItem('cfg',JSON.stringify(CFG));
const saveNgo=()=>localStorage.setItem('ngos',JSON.stringify(NGO));
const saveLog=()=>localStorage.setItem('dlog',JSON.stringify(DLOG));
const NONFOOD=/paracetamol|tablet|capsule|syrup|medicine|ointment|drug|soap|shampoo|cream|lotion|detergent|cosmetic|toothpaste/i;
const isFood=p=>!NONFOOD.test(p.name);
const inr=n=>'₹'+Number(n).toFixed(0);

/* ---------- 1. AI Expiry Risk Score (0-100) ----------
   45 pts  time pressure   : fewer days left  -> higher
   40 pts  unsold chance   : predicted unsold % of stock
   15 pts  value at stake  : unsold value vs. biggest unsold value in store */
function scoreAll(){
 const live=P.filter(p=>days(p)>=0);
 const vals=live.map(p=>risk(p).left*p.price),mx=Math.max(1,...vals);
 return P.map(p=>{const d=days(p);
  if(d<0)return{p,score:100,lvl:'Expired',t:0,u:0,v:0,left:p.quantity,pct:100};
  const r=risk(p),t=45*(1-Math.min(d,14)/14),u=40*r.pct/100,v=15*(r.left*p.price)/mx,s=Math.round(t+u+v);
  return{p,score:s,lvl:s>=75?'Critical':s>=50?'High':s>=25?'Medium':'Low',t,u,v,left:r.left,pct:r.pct}});
}
const lvlCls=l=>({Expired:'r',Critical:'r',High:'o',Medium:'y',Low:'g'}[l]);
const bar=(s,c)=>`<div class="bar"><i class="${c}" style="width:${Math.min(100,s)}%"></i></div>`;
const why=x=>x.lvl==='Expired'?'Already expired':[x.t>=30?'expires very soon':'',x.u>=24?x.pct+'% likely unsold':'',x.v>=9?'high ₹ value at stake':''].filter(Boolean).join(', ')||'selling well / enough time';

function renderRisk(){
 const A=scoreAll().sort((a,b)=>b.score-a.score);
 $('#cHigh').textContent=A.filter(x=>x.lvl==='Critical'||x.lvl==='High').length;
 $('#scoreT').innerHTML=tbl(['Product','Branch','Days left','Risk score','Level','Main reasons'],
  A.map(x=>[esc(x.p.name),esc(x.p.branch),days(x.p)<0?'Expired':days(x.p),`<b>${x.score}</b>/100 ${bar(x.score,lvlCls(x.lvl))}`,`<span class="tag ${lvlCls(x.lvl)}">${x.lvl}</span>`,why(x)]));
 const br={};A.filter(x=>x.lvl!=='Expired').forEach(x=>{const b=br[x.p.branch]=br[x.p.branch]||{s:0,n:0};b.s+=x.score;b.n++});
 $('#branchScore').innerHTML=tbl(['Branch','Avg risk score'],Object.entries(br).map(([k,b])=>{const s=Math.round(b.s/b.n);return[esc(k),`<b>${s}</b> ${bar(s,s>=50?'r':s>=25?'o':'g')}`]}));
}

/* ---------- 2. Dynamic discount + unsold prediction ----------
   Demand model: selling rate x (1 + elasticity * discount).
   For each product we test discounts 0..max in 5% steps and choose the
   SMALLEST discount that gets (almost) the best expected revenue. */
function sim(p,x){const h=Math.max(days(p),1),sold=Math.min(p.quantity,p.sales*(1+CFG.elast*x)*h);
 return{unsold:p.quantity-sold,rev:p.price*(1-x)*sold,sold}}
function bestDisc(p){
 const base=sim(p,0);if(base.unsold<0.5)return{x:0,base,after:base};
 let rows=[];for(let x=0;x<=CFG.maxDisc/100+1e-9;x+=.05)rows.push({x:+x.toFixed(2),...sim(p,x)});
 const m=Math.max(...rows.map(r=>r.rev)),pick=rows.find(r=>r.rev>=m*.98);
 return{x:pick.x,base,after:pick}}
function dynRows(){return P.map((p,i)=>({p,i,d:days(p)})).filter(o=>o.d>=0&&o.d<=14).map(o=>({...o,...bestDisc(o.p)})).filter(o=>o.base.unsold>=0.5)
 .sort((a,b)=>b.base.unsold*b.p.price-a.base.unsold*a.p.price)}

function renderDyn(){
 const R=dynRows();
 $('#dynT').innerHTML=tbl(['Product','Branch','Days left','Predicted unsold (now)','Suggested discount','New price','Predicted unsold (after)','Expected revenue','Action'],
  R.map(o=>{const p=o.p,ap=p.disc!=null;return[esc(p.name),esc(p.branch),o.d,Math.ceil(o.base.unsold)+' units',
   `<b>${Math.round(o.x*100)}%</b>`,'₹'+(p.price*(1-o.x)).toFixed(2),Math.ceil(o.after.unsold)+' units',inr(o.after.rev)+' <span class="muted">(vs '+inr(o.base.rev)+')</span>',
   ap?`<span class="tag g">Applied ${Math.round(p.disc*100)}%</span> <a href="#" onclick="undoDisc(${o.i});return false">undo</a>`:(o.x>0?`<button class="sm" onclick="applyDisc(${o.i},${o.x})">Apply</button>`:'<span class="muted">no discount needed</span>')]}));
 const tb=R.reduce((s,o)=>s+o.base.unsold*o.p.price,0),ta=R.reduce((s,o)=>s+o.after.unsold*o.p.price,0),rb=R.reduce((s,o)=>s+o.base.rev,0),ra=R.reduce((s,o)=>s+o.after.rev,0);
 $('#dynSum').innerHTML=`<div class="card"><small>Unsold stock value (no action)</small><b>${inr(tb)}</b></div><div class="card"><small>Unsold stock value (with discounts)</small><b>${inr(ta)}</b></div><div class="card"><small>Extra revenue recovered</small><b>${inr(Math.max(0,ra-rb))}</b></div>`;
 const br={};R.forEach(o=>{const b=br[o.p.branch]=br[o.p.branch]||{a:0,b:0};b.b+=o.base.unsold;b.a+=o.after.unsold});
 const mx=Math.max(1,...Object.values(br).map(b=>b.b));
 $('#dynBr').innerHTML=tbl(['Branch','Unsold units – before','Unsold units – after discount'],Object.entries(br).map(([k,b])=>[esc(k),`${Math.ceil(b.b)} ${bar(b.b/mx*100,'o')}`,`${Math.ceil(b.a)} ${bar(b.a/mx*100,'g')}`]));
}
function applyDisc(i,x){P[i].disc=x;save();render()}
function undoDisc(i){delete P[i].disc;save();render()}

/* ---------- 3. Smart Food Rescue Donation ---------- */
function donCands(){
 return P.map((p,i)=>({p,i,d:days(p)})).filter(o=>o.d>=0&&o.d<=CFG.donDays&&isFood(o.p)).map(o=>{
  const x=o.p.disc!=null?o.p.disc:bestDisc(o.p).x,u=Math.floor(sim(o.p,x).unsold+0.999);return{...o,x,qty:Math.min(o.p.quantity,u)}}).filter(o=>o.qty>=1)}
function ngoFor(branch){const m=NGO.filter(n=>n.area&&branch.toLowerCase().includes(n.area.toLowerCase())||n.area&&n.area.toLowerCase().includes(branch.toLowerCase()));return m.length?m:NGO}
function donMsg(o,n){return`Hello ${n.name}, ${o.p.branch} branch has surplus food available for donation: ${o.qty} x ${o.p.name} (best before ${o.p.expiry}). Safe to consume, please arrange pickup today. – ExpiryAI`}

function renderDon(){
 const C=donCands();
 $('#donT').innerHTML=tbl(['Product','Branch','Days left','Surplus to donate','Value','NGO / Send request','Done'],C.map(o=>{
  const ng=ngoFor(o.p.branch),links=ng.length?ng.map(n=>`<a target="_blank" href="https://wa.me/${String(n.wa||'').replace(/\D/g,'')}?text=${encodeURIComponent(donMsg(o,n))}">💬 ${esc(n.name)}</a>`).join('<br>'):'<span class="muted">Add an NGO below</span>';
  return[esc(o.p.name),esc(o.p.branch),o.d===0?'<span class="tag r">Today</span>':o.d+'d',o.qty+' units',inr(o.qty*o.p.price),links,`<button class="sm" onclick="donate(${o.i},${o.qty})">Mark donated</button>`]}));
 const ex=P.filter(p=>days(p)>=0&&days(p)<=CFG.donDays&&!isFood(p));
 $('#donNote').innerHTML=(ex.length?`Not offered for food rescue (non-food / medicine): ${ex.map(p=>esc(p.name)).join(', ')}. `:'')+'Expired items are never listed – they cannot be donated safely.';
 const u=DLOG.reduce((s,l)=>s+l.qty,0),v=DLOG.reduce((s,l)=>s+l.value,0);
 $('#donStat').innerHTML=`<div class="card"><small>Units rescued</small><b>${u}</b></div><div class="card"><small>Value rescued (₹)</small><b>${v.toFixed(0)}</b></div><div class="card"><small>Est. meals served*</small><b>${u}</b></div><div class="card"><small>Donations made</small><b>${DLOG.length}</b></div>`;
 $('#ngoT').innerHTML=tbl(['NGO','WhatsApp','Email','Area / Branch',''],NGO.map((n,i)=>[esc(n.name),esc(n.wa||''),esc(n.mail||''),esc(n.area||'All'),`<a href="#" onclick="delNgo(${i});return false">🗑</a>`]));
 $('#logT').innerHTML=tbl(['Date','Product','Branch','Qty','Value ₹','NGO'],DLOG.slice().reverse().map(l=>[l.date,esc(l.name),esc(l.branch),l.qty,l.value.toFixed(0),esc(l.ngo||'-')]));
}
function donate(i,qty){const p=P[i],ngo=prompt('Which NGO collected it? (optional)',(ngoFor(p.branch)[0]||{}).name||'');if(ngo===null)return;
 DLOG.push({date:new Date().toISOString().slice(0,10),name:p.name,branch:p.branch,qty,value:qty*p.price,ngo});saveLog();
 p.quantity-=qty;if(p.quantity<=0)P.splice(i,1);save();render()}
function delNgo(i){NGO.splice(i,1);saveNgo();render()}

/* ---------- wiring ---------- */
function extra(){renderRisk();renderDyn();renderDon()}
$('#ngoF').onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));NGO.push({name:d.name,wa:d.wa,mail:d.mail,area:d.area});saveNgo();e.target.reset();render()};
$('#dlLog').onclick=()=>{const t='Date,Product,Branch,Qty,Value,NGO\n'+DLOG.map(l=>[l.date,l.name,l.branch,l.qty,l.value,l.ngo].map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='donation_log.csv';a.click()};
[['cfgE','elast'],['cfgM','maxDisc'],['cfgD','donDays']].forEach(([id,k])=>{const el=$('#'+id);el.value=CFG[k];el.onchange=()=>{CFG[k]=Math.max(0,+el.value||0);saveCfg();render()}});
render();
