const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s);
let P=JSON.parse(localStorage.getItem('prods')||'[]'),C=JSON.parse(localStorage.getItem('contact')||'{}');
const save=()=>localStorage.setItem('prods',JSON.stringify(P));
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const days=p=>Math.round((new Date(p.expiry)-today())/864e5);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tbl=(h,rows)=>rows.length?`<div style="overflow:auto"><table><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`:'<p class="muted">No data</p>';
const tag=d=>d<0?'<span class="tag r">Expired</span>':d<=3?`<span class="tag r">${d}d</span>`:d<=7?`<span class="tag o">${d}d</span>`:`<span class="tag g">${d}d</span>`;
// ---- AI logic ----
const risk=p=>{const d=Math.max(days(p),1),sold=p.sales*d,left=Math.max(p.quantity-sold,0);return{left:Math.ceil(left),pct:p.quantity?Math.round(left/p.quantity*100):0}};
const disc=p=>{const d=days(p),r=risk(p).pct;if(d<0||r==0)return 0;return d<=1?50:d<=3?35:d<=7?25:r>50&&d<=14?15:0};
function render(){
 const live=P.filter(p=>days(p)>=0),near=live.filter(p=>days(p)<=7).sort((a,b)=>days(a)-days(b)),exp=P.filter(p=>days(p)<0);
 $('#cTotal').textContent=P.length;$('#cNear').textContent=near.length;$('#cExp').textContent=exp.length;
 $('#cLoss').textContent=exp.reduce((s,p)=>s+p.quantity*p.price,0).toFixed(0);
 const row=p=>[esc(p.name),esc(p.branch),p.quantity,p.expiry,tag(days(p))];
 $('#nearT').innerHTML=tbl(['Product','Branch','Qty','Expiry','Left'],near.map(row));
 $('#expT').innerHTML=tbl(['Product','Branch','Qty','Expiry','Status'],exp.map(row));
 const q=($('#q').value||'').toLowerCase();
 $('#allT').innerHTML=tbl(['Product','Barcode','Branch','Qty','₹','Expiry','Left',''],P.map((p,i)=>[esc(p.name),esc(p.barcode),esc(p.branch),p.quantity,p.price,p.expiry,tag(days(p)),`<a href="#" onclick="del(${i});return false">🗑</a>`]).filter((r,i)=>(P[i].name+P[i].barcode).toLowerCase().includes(q)));
 const rk=live.map(p=>({p,...risk(p)})).filter(x=>x.left>0&&days(x.p)<=14).sort((a,b)=>b.pct-a.pct);
 $('#riskT').innerHTML=tbl(['Product','Branch','Days left','Predicted unsold','Risk'],rk.map(x=>[esc(x.p.name),esc(x.p.branch),days(x.p),x.left+' units',`<span class="tag ${x.pct>60?'r':'o'}">${x.pct}%</span>`]));
 const plan={};P.forEach(p=>{const k=p.name;plan[k]=plan[k]||{stock:0,sales:0};if(days(p)>=0)plan[k].stock+=p.quantity;plan[k].sales=Math.max(plan[k].sales,p.sales)});
 $('#planT').innerHTML=tbl(['Product','Stock','14-day demand','Recommendation'],Object.entries(plan).map(([n,v])=>{const dm=Math.ceil(v.sales*14),diff=dm-v.stock;return[esc(n),v.stock,dm,diff>0?`<span class="tag o">Order +${diff}</span>`:v.stock>dm*2?'<span class="tag r">Reduce ordering</span>':'<span class="tag g">OK</span>']}));
 $('#fefoT').innerHTML=tbl(['#','Product','Branch','Qty','Expiry','Action'],[...live].sort((a,b)=>new Date(a.expiry)-new Date(b.expiry)).map((p,i)=>[i+1,esc(p.name),esc(p.branch),p.quantity,p.expiry,days(p)<=7?'⬆ Move to FRONT':'Normal']));
 const br={};P.forEach(p=>{const b=br[p.branch]=br[p.branch]||{n:0,e:0,l:0,t:0};b.t++;if(days(p)<0){b.e++;b.l+=p.quantity*p.price}else if(days(p)<=7)b.n++});
 window.rep=Object.entries(br);
 $('#repT').innerHTML=tbl(['Branch','Products','Near expiry','Expired','Loss ₹'],rep.map(([k,b])=>[esc(k),b.t,b.n,b.e,b.l.toFixed(0)]));
 alerts();
 if(window.extra)extra();
}
function alerts(){const A=P.filter(p=>[7,3,2,1].includes(days(p)));
 $('#noteT').innerHTML=tbl(['Product','Branch','Days left','Send'],A.map(p=>{const m=`ALERT: ${p.name} (${p.branch}) expires in ${days(p)} day(s). Qty: ${p.quantity}`;
  return[esc(p.name),esc(p.branch),days(p),`<a target="_blank" href="mailto:${encodeURIComponent(C.mail||'')}?subject=Expiry Alert&body=${encodeURIComponent(m)}">📧 Email</a> | <a target="_blank" href="https://wa.me/${(C.wa||'').replace(/\D/g,'')}?text=${encodeURIComponent(m)}">💬 WhatsApp</a>`]}));
 if(A.length&&window.Notification&&Notification.permission==='granted'&&!sessionStorage.n){sessionStorage.n=1;new Notification('ExpiryAI',{body:A.length+' product(s) expiring in 7/3/2/1 days'})}}
function del(i){P.splice(i,1);save();render()}
$$('nav a').forEach(a=>a.onclick=()=>{$$('nav a,.tab').forEach(x=>x.classList.remove('on'));a.classList.add('on');$('#'+a.dataset.t).classList.add('on')});
$('#f').onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));P.push({name:d.name,barcode:d.barcode,branch:d.branch,quantity:+d.quantity,price:+d.price,expiry:d.expiry,sales:+d.sales||1});save();e.target.reset();render()};
$('#csv').onchange=e=>{const r=new FileReader();r.onload=()=>{r.result.split(/\r?\n/).slice(1).filter(l=>l.trim()).forEach(l=>{const c=l.split(',').map(x=>x.trim());if(c.length>=6)P.push({name:c[0],barcode:c[1],branch:c[2],quantity:+c[3],price:+c[4],expiry:c[5],sales:+c[6]||1})});save();render();alert('Uploaded ✔')};r.readAsText(e.target.files[0])};
$('#q').oninput=render;
$('#save').onclick=()=>{C={mail:$('#mail').value,wa:$('#wa').value};localStorage.setItem('contact',JSON.stringify(C));alerts()};
$('#mail').value=C.mail||'';$('#wa').value=C.wa||'';
$('#perm').onclick=()=>Notification.requestPermission().then(alerts);
$('#dl').onclick=()=>{const t='Branch,Products,Near,Expired,Loss\n'+rep.map(([k,b])=>[k,b.t,b.n,b.e,b.l].join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='expiry_report.csv';a.click()};
$('#scan').onclick=async()=>{if(!('BarcodeDetector' in window))return alert('Barcode scan not supported in this browser. Use Chrome (Android/desktop) or a USB scanner – it types into the Barcode field.');
 const v=$('#vid');v.hidden=false;v.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});await v.play();const bd=new BarcodeDetector();
 const t=setInterval(async()=>{const r=await bd.detect(v);if(r.length){$('#bc').value=r[0].rawValue;clearInterval(t);v.srcObject.getTracks().forEach(x=>x.stop());v.hidden=true}},400)};
render();
