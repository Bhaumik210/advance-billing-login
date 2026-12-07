/* ============================ assets/js/core.js ============================
   Utilities · seeded store · QR helpers · toasts · modal · view lifecycle.
   Loaded first; every other module builds on these globals.
=========================================================================== */
'use strict';

/* ---------- utils ---------- */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=(n,l=2)=>String(n).padStart(l,'0');
let _uid=0; const uid=()=>++_uid;
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const isoToday=()=>iso(new Date());
const isoAdd=(base,days)=>{const d=new Date(base);d.setDate(d.getDate()+days);return iso(d);};
const parseISO=s=>new Date(s+'T00:00:00');
const fmtD=s=>parseISO(s).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
const inr0=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
const inr2=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2});
const money=(n,dec=false)=>dec?inr2.format(+n||0):inr0.format(Math.round(+n||0));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const initials=n=>String(n||'U').trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
const mulberry=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const debounce=(fn,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};};
const emailOK=v=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const phoneOK=v=>v.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'').length===10;
const gstinOK=v=>/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v);
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ---------- Django backend connection ---------- */
function djangoCsrfToken(){
  return document.querySelector(
    '#djangoCsrfForm input[name="csrfmiddlewaretoken"]'
  )?.value || '';
}

async function djangoRequest(url, options={}){
  const method=(options.method||'GET').toUpperCase();
  const headers=new Headers(options.headers||{});
  headers.set('Accept',headers.get('Accept')||'application/json');

  if(!['GET','HEAD','OPTIONS','TRACE'].includes(method)){
    const token=djangoCsrfToken();
    if(token)headers.set('X-CSRFToken',token);
  }

  const response=await fetch(url,{
    ...options,
    method,
    headers,
    credentials:'same-origin'
  });

  const contentType=response.headers.get('content-type')||'';
  const result=contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if(!response.ok){
    const message=typeof result==='object'
      ? result.message||result.error||'Request failed.'
      : 'Request failed. Please try again.';
    throw new Error(message);
  }

  return {response,data:result};
}
async function copyText(t){try{await navigator.clipboard.writeText(t);toast('success','Copied to clipboard');}catch{toast('warning','Copy blocked by browser','Select and copy manually.');}}
function dlDataURL(url,name){const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();}

const W_ONES=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
const W_TENS=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
const w2=n=>n<20?W_ONES[n]:W_TENS[Math.floor(n/10)]+(n%10?' '+W_ONES[n%10]:'');
const w3=n=>{const h=Math.floor(n/100),r=n%100;return(h?W_ONES[h]+' Hundred'+(r?' ':''):'')+(r?w2(r):'');};
function words(n){n=Math.round(Math.abs(n));if(!n)return'Rupees Zero only';const p=[];const cr=Math.floor(n/1e7);n%=1e7;const la=Math.floor(n/1e5);n%=1e5;const th=Math.floor(n/1e3);n%=1e3;if(cr)p.push(w3(cr)+' Crore');if(la)p.push(w2(la)+' Lakh');if(th)p.push(w2(th)+' Thousand');if(n)p.push(w3(n));return'Rupees '+p.join(' ')+' only';}

function spark(data,color,w=130,h=40){
  if(!data.length)data=[0,0];
  const mx=Math.max(...data,1),mn=Math.min(...data,0);
  const pts=data.map((v,i)=>[(i/(data.length-1||1))*w,h-4-((v-mn)/(mx-mn||1))*(h-9)]);
  const line=pts.map(p=>p.map(x=>x.toFixed(1)).join(',')).join(' ');const g='sg'+uid();
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="0,${h} ${line} ${w},${h}" fill="url(#${g})"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* brand mark (recreated from the supplied logo) */
function logoSVG(s=40,anim=false){const n=uid();return `<svg width="${s}" height="${s}" viewBox="0 0 240 240" fill="none" class="logo-mark${anim?' logo-anim':''}" aria-hidden="true">
<defs>
<linearGradient id="la${n}" x1="128" y1="30" x2="70" y2="210" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e9d5ff"/><stop offset=".28" stop-color="#c084fc"/><stop offset=".62" stop-color="#8b5cf6"/><stop offset="1" stop-color="#4f46e5"/></linearGradient>
<linearGradient id="lb${n}" x1="150" y1="60" x2="205" y2="185" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a855f7"/><stop offset="1" stop-color="#6366f1"/></linearGradient>
<linearGradient id="ls${n}" x1="20" y1="180" x2="220" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c7c9de"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#e4e4f4"/></linearGradient>
</defs>
<path d="M20 182 A105 34 -18 0 1 220 118" stroke="url(#ls${n})" stroke-width="9" stroke-linecap="round" opacity=".85"/>
<path d="M128 34 L158 92 L94 196 C88 210 72 215 60 208 C50 202 49 191 55 182 Z" fill="url(#la${n})"/>
<path d="M128 34 L206 176 L173 188 L112 66 Z" fill="url(#lb${n})"/>
<path d="M176 152 L206 176 L194 206 L163 181 Z" fill="url(#ls${n})"/>
<path d="M20 182 A105 34 -18 0 0 220 118" stroke="url(#ls${n})" stroke-width="10" stroke-linecap="round"/>
<path class="orbit-comet" d="M20 182 A105 34 -18 0 0 220 118 A105 34 -18 0 1 20 182" stroke="#ffffff" stroke-width="4" stroke-linecap="round" fill="none"/>
</svg>`;}

/* ---------- store (mirrors the Django models) ---------- */
const LS='absqr.v1';
let storageOK=true;
try{localStorage.setItem('__t','1');localStorage.removeItem('__t');}catch{storageOK=false;}
const CATS=['POS Hardware','Peripherals','Networking','Power & Cables','Consumables','Security'];
const CAT_ICON={'POS Hardware':'bi-upc-scan','Peripherals':'bi-keyboard','Networking':'bi-hdd-network','Power & Cables':'bi-plug','Consumables':'bi-receipt','Security':'bi-camera-video'};
const CAT_HUE=['it-vio','it-blu','it-mag','it-amb','it-grn','it-ros'];
const STATES=['Madhya Pradesh','Maharashtra','Delhi','Karnataka','Tamil Nadu','Gujarat','Uttar Pradesh','Rajasthan','West Bengal','Telangana','Kerala','Punjab','Other'];

function totalsCalc(items,roundOff){
  let sub=0,disc=0,gst=0;
  items.forEach(it=>{const base=(+it.qty||0)*(+it.rate||0);const d=base*(+it.discPct||0)/100;const g=(base-d)*(+it.gstPct||0)/100;it._base=base;it._disc=d;it._gst=g;it._line=base-d+g;sub+=base;disc+=d;gst+=g;});
  const raw=sub-disc+gst;const total=roundOff?Math.round(raw):Math.round(raw*100)/100;
  return {sub,disc,gst,raw,round:Math.round((total-raw)*100)/100,total};
}
function qrPayload(inv){return JSON.stringify({app:'ABS',v:1,id:inv.id,customer:inv.customerName,items:inv.items.length,total:inv.total,date:inv.date,status:inv.status==='paid'?'Paid':'Pending'});}

function seed(){
  const rnd=mulberry(20261130), today=new Date();
  const P=(id,name,cat,hsn,price,stock,gst,unit,reorder,desc)=>({id,name,category:cat,hsn,price,stock,gstPct:gst,unit,reorder,desc,sku:'SKU-'+cat.replace(/[^A-Z]/g,'').slice(0,2).toUpperCase()+'-'+pad(id.slice(1),3)});
  const products=[
    P('p1','POS Touch Terminal 15"','POS Hardware','8470',32999,14,18,'pcs',4,'Capacitive dual-display terminal, Windows-ready, 8GB / 256GB SSD.'),
    P('p2','Wireless Barcode Scanner X2','POS Hardware','8471',4999,42,18,'pcs',8,'2.4GHz 1D/2D imager with stand, 60m range.'),
    P('p3','Thermal Receipt Printer T80','POS Hardware','8443',8499,26,18,'pcs',6,'80mm auto-cutter, 260mm/s, USB + LAN.'),
    P('p4','Android POS Tablet 10"','POS Hardware','8471',18499,11,18,'pcs',4,'Octa-core billing tablet with docking cradle.'),
    P('p5','Inventory Handheld PDA','POS Hardware','8471',24999,7,18,'pcs',3,'Rugged stock-taking PDA with laser engine.'),
    P('p6','Bluetooth Keyboard K380','Peripherals','8471',2799,38,18,'pcs',8,'Multi-device compact keyboard.'),
    P('p7','LED Monitor 24" FHD','Peripherals','8528',9299,19,18,'pcs',5,'IPS panel, 75Hz, HDMI + VGA.'),
    P('p8','Digital Weighing Scale 30kg','Peripherals','8423',3499,16,18,'pcs',5,'Dual-display retail scale, 1g precision.'),
    P('p9','Router AX1800 Dual-Band','Networking','8517',3899,23,18,'pcs',6,'Wi-Fi 6 mesh-ready gigabit router.'),
    P('p10','CCTV Dome Camera 4MP','Security','8525',2899,31,18,'pcs',8,'IP66 night-vision dome, PoE.'),
    P('p11','UPS 600VA Line-Interactive','Power & Cables','8504',3199,3,18,'pcs',5,'Backup for POS counter, AVR protected.'),
    P('p12','USB-C Fast Charger 65W','Power & Cables','8504',1899,54,18,'pcs',10,'GaN dual-port charger.'),
    P('p13','HDMI Cable 2m Braided','Power & Cables','8544',449,6,18,'pcs',8,'4K@60Hz gold-plated cable.'),
    P('p14','Label Roll 50×25mm (10 pack)','Consumables','4821',649,4,12,'pack',10,'Direct-thermal barcode labels, 1000/roll.'),
    P('p15','Thermal Paper Roll 80mm (10 pack)','Consumables','4823',899,62,12,'pack',12,'BPA-free 60m receipt rolls.'),
    P('p16','QR Display Standee Acrylic','Consumables','3926',349,48,12,'pcs',10,'Counter-top UPI / invoice QR stand.')
  ];
  const C=(id,name,contact,email,phone,city,state,gstin,off)=>({id,name,contact,email,phone,address:'',city,state,gstin,joined:isoAdd(today,-off)});
  const customers=[
    C('c1','Sharma General Store','Rohit Sharma','rohit@sharmastore.in','9826011223','Jaipur','Rajasthan','08AARPS1234K1Z6',112),
    C('c2','Krishna Supermart','Neha Krishnan','neha@krishnamart.in','9822033445','Pune','Maharashtra','27AABCK5678M1Z2',104),
    C('c3','Balaji Electronics','Suresh Iyer','suresh@balajielec.in','9840055667','Chennai','Tamil Nadu','33AADCB9012Q1Z8',96),
    C('c4','Gupta Medical Agency','Amit Gupta','amit@guptamedical.in','9839077889','Lucknow','Uttar Pradesh','09AAFCG3456R1Z4',88),
    C('c5','Singh Auto Parts','Harpreet Singh','harpreet@singhauto.in','9815099001','Ludhiana','Punjab','03AAHCS7890T1Z0',74),
    C('c6','Patel Hardware & Tools','Mitesh Patel','mitesh@patelhardware.in','9825022334','Ahmedabad','Gujarat','24AAJCP2345V1Z7',66),
    C('c7','Reddy Mobile Point','Kiran Reddy','kiran@reddymobile.in','9848044556','Hyderabad','Telangana','36AALCR6789W1Z3',58),
    C('c8','Das Book Depot','Ananya Das','ananya@dasbooks.in','9830066778','Kolkata','West Bengal','19AANCD0123X1Z9',41),
    C('c9','Verma Garments','Pooja Verma','pooja@vermagarments.in','9811088990','New Delhi','Delhi','07AAQCV4567Y1Z5',26),
    C('c10','Iqbal Traders','Mohd. Iqbal','iqbal@iqbaltraders.in','9827010112','Bhopal','Madhya Pradesh','23AASCI8901Z1Z1',12),
    C('c11','Nair Café Supplies','Devika Nair','devika@naircafe.in','9847032334','Kochi','Kerala','32AAUCN3456A1Z6',6),
    C('c12','Joshi Sports Hub','Mandar Joshi','mandar@joshisports.in','9823054556','Nagpur','Maharashtra','27AAWCJ7890B1Z2',2)
  ];
  customers.forEach((c,i)=>{c.address=['12 MG Road','Shop 4, Orbit Plaza','221 Station Road','7 Lake View Market','34 Ring Road','15 Gandhi Chowk'][i%6]+', '+c.city;});
  const offsets=[97,90,83,75,68,60,52,46,40,35,31,27,24,21,18,15,13,11,9,8,6,5,4,3,2,1,0,0];
  const forcedPending=new Set([13,15,16,19,22,24,26]);
  const notes=['Delivered via surface transport. E-way bill attached.','Payment via UPI preferred. Thank you for your business!','Installation scheduled within 48 hours of delivery.','Goods checked & sealed in front of customer.',''];
  const invoices=[];
  for(let i=0;i<offsets.length;i++){
    const date=isoAdd(today,-offsets[i]);
    const cust=customers[Math.floor(rnd()*customers.length)];
    const nItems=1+Math.floor(rnd()*4);const used=new Set();const items=[];
    for(let k=0;k<nItems;k++){let p;do{p=products[Math.floor(rnd()*products.length)];}while(used.has(p.id));used.add(p.id);
      items.push({productId:p.id,name:p.name,hsn:p.hsn,qty:1+Math.floor(rnd()*5),rate:p.price,gstPct:p.gstPct,discPct:[0,0,0,0,5,10][Math.floor(rnd()*6)]});}
    const t=totalsCalc(items,true);
    const paid=!forcedPending.has(i)&&(offsets[i]>9?rnd()<.9:rnd()<.65);
    const inv={id:`INV-${today.getFullYear()}-${pad(i+1,4)}`,customerId:cust.id,customerName:cust.name,date,due:isoAdd(parseISO(date),15),items,status:paid?'paid':'pending',paidDate:paid?isoAdd(parseISO(date),Math.floor(rnd()*5)):'',notes:notes[Math.floor(rnd()*notes.length)],sub:t.sub,disc:t.disc,gst:t.gst,total:t.total,createdBy:rnd()<.8?'admin@advancebilling.in':'priya@advancebilling.in'};
    inv.qr=qrPayload(inv);invoices.push(inv);
  }
  return {
    users:[
      {name:'Aarav Mehta',email:'admin@advancebilling.in',phone:'9826041234',pass:'admin123',role:'admin',company:'Advance Technologies',address:'2nd Floor, Orbit Plaza, MG Road, Indore',joined:isoAdd(today,-120)},
      {name:'Priya Sharma',email:'priya@advancebilling.in',phone:'9893055667',pass:'distro123',role:'distributor',company:'Sharma Distribution Co.',address:'48 Udyog Nagar, Indore',joined:isoAdd(today,-80)}
    ],
    session:{email:'admin@advancebilling.in',role:'admin',exp:Date.now()+30*864e5},
    settings:{biz:'Advance Technologies',gstin:'23AABCA1234F1Z5',address:'2nd Floor, Orbit Plaza, MG Road, Indore, MP 452001',phone:'+91 98260 41234',email:'billing@advancetech.in',prefix:'INV',defaultGst:18,roundOff:true,terms:'Goods once sold may be returned within 7 days with original packaging. Payment due within 15 days of invoice date. Subject to Indore jurisdiction.'},
    products,customers,invoices,seq:offsets.length,
    views:[{id:'v1',name:'Needs follow-up',f:{q:'',status:'unpaid',sort:'date',dir:-1}}],
    scans:[{t:Date.now()-864e5,ok:true,label:invoices[invoices.length-3].id},{t:Date.now()-2*864e5,ok:false,label:'Unreadable image'}],
    ui:{readNotifs:[]}
  };
}

let DB;
function load(){if(!storageOK)return null;try{const raw=localStorage.getItem(LS);return raw?JSON.parse(raw):null;}catch{return null;}}
function persist(){if(!storageOK)return;try{localStorage.setItem(LS,JSON.stringify(DB));}catch{}}
const totalsOf=items=>totalsCalc(items,DB.settings.roundOff);
const invById=id=>DB.invoices.find(i=>i.id===id);
const prodById=id=>DB.products.find(p=>p.id===id);
const custById=id=>DB.customers.find(c=>c.id===id);
const isOverdue=inv=>inv.status==='pending'&&inv.due<isoToday();
const statusOf=inv=>inv.status==='paid'?'paid':(isOverdue(inv)?'overdue':'pending');
const stBadge=inv=>{const s=statusOf(inv);return `<span class="st st-${s}">${s[0].toUpperCase()+s.slice(1)}</span>`;};
const lowStock=()=>DB.products.filter(p=>p.stock<=p.reorder);
const custBilled=id=>{let t=0,n=0;DB.invoices.forEach(i=>{if(i.customerId===id){t+=i.total;n++;}});return{t,n};};
const peekId=()=>`${DB.settings.prefix}-${new Date().getFullYear()}-${pad(DB.seq+1,4)}`;
const commitId=()=>{DB.seq++;return `${DB.settings.prefix}-${new Date().getFullYear()}-${pad(DB.seq,4)}`;};
const activeSession=()=>DB.session&&DB.session.exp>Date.now()?DB.session:null;
const me=()=>DB.users.find(u=>u.email===DB.session?.email)||DB.users[0];

/* ---------- QR helpers ---------- */
const qrCache=new Map();
function getQR(text,size=220){
  const k=text+'@'+size;if(qrCache.has(k))return qrCache.get(k);
  if(!window.QRCode)return null;
  const st=$('#qrStage');st.innerHTML='';
  new QRCode(st,{text,width:size,height:size,colorDark:'#17133a',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});
  const c=st.querySelector('canvas');const url=c?c.toDataURL('image/png'):(st.querySelector('img')?.src||null);
  qrCache.set(k,url);return url;
}
function sampleCanvasFor(inv){
  return new Promise(res=>{
    const url=getQR(qrPayload(inv),240);
    const cv=document.createElement('canvas');cv.width=cv.height=320;
    const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,320,320);
    if(!url){res(cv);return;}
    const im=new Image();
    im.onload=()=>{cx.drawImage(im,40,40,240,240);res(cv);};
    im.onerror=()=>res(cv);
    im.src=url;
  });
}

/* ---------- toasts (queue-safe) ---------- */
const toastActs=new Map();
function toast(type,title,msg='',opts={}){
  const id='t'+uid(),dur=opts.dur||(opts.action?8000:4500);
  const icons={success:'bi-check-circle-fill',error:'bi-x-circle-fill',warning:'bi-exclamation-triangle-fill',info:'bi-info-circle-fill'};
  const el=document.createElement('div');el.className='toast2 '+type;el.id=id;
  el.innerHTML=`<i class="bi ${icons[type]||icons.info} ti"></i><div class="flex-grow-1"><div class="tt">${esc(title)}</div>${msg?`<div class="tm">${msg}</div>`:''}${opts.action?`<button class="btn btn-soft btn-xs mt-2" data-action="toast-act" data-tid="${id}">${esc(opts.action.label)}</button>`:''}</div><button class="btn-close2" data-action="toast-close" data-tid="${id}" aria-label="Dismiss"><i class="bi bi-x"></i></button><span class="bar" style="animation-duration:${dur}ms"></span>`;
  if(opts.action)toastActs.set(id,opts.action.fn);
  const box=$('#toasts');box.appendChild(el);
  const live=[...box.children].filter(n=>!n._closing);
  if(live.length>4)live.slice(0,live.length-4).forEach(n=>dismissToast(n.id));
  el._timer=setTimeout(()=>dismissToast(id),dur);
}
function dismissToast(id){
  const el=document.getElementById(id);if(!el||el._closing)return;
  el._closing=true;clearTimeout(el._timer);toastActs.delete(id);
  el.classList.add('out');setTimeout(()=>el.remove(),300);
}

/* ---------- modal ---------- */
let modalAC=null;
function openModal({title,body,footer='',onMount,lg=false}){
  const wrap=$('#appModal'),dlg=$('.modal-dialog',wrap);
  dlg.classList.toggle('modal-lg',lg);
  $('.modal-content',wrap).innerHTML=`<div class="modal-header"><h5 class="modal-title disp">${title}</h5><button class="btn-close2" data-bs-dismiss="modal" aria-label="Close"><i class="bi bi-x-lg"></i></button></div><div class="modal-body">${body}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}`;
  modalAC=new AbortController();
  wrap.addEventListener('hidden.bs.modal',()=>{modalAC?.abort();$('.modal-content',wrap).innerHTML='';},{once:true});
  bootstrap.Modal.getOrCreateInstance(wrap).show();
  onMount&&onMount(modalAC.signal);
}
function closeModal(){bootstrap.Modal.getInstance($('#appModal'))?.hide();}
function confirmDlg({title,body,ok='Delete',tone='danger'}){
  return new Promise(res=>{
    let done=false;const wrap=$('#appModal');
    $('.modal-dialog',wrap).classList.remove('modal-lg');
    $('.modal-content',wrap).innerHTML=`<div class="modal-header"><h5 class="modal-title disp">${title}</h5><button class="btn-close2" data-bs-dismiss="modal"><i class="bi bi-x-lg"></i></button></div><div class="modal-body small2 mut">${body}</div><div class="modal-footer"><button class="btn btn-ghost" data-mcancel>Cancel</button><button class="btn ${tone==='danger'?'btn-danger':'btn-grad'}" data-mok>${esc(ok)}</button></div>`;
    const m=bootstrap.Modal.getOrCreateInstance(wrap),ac=new AbortController();
    wrap.addEventListener('click',e=>{if(e.target.closest('[data-mok]')){done=true;res(true);m.hide();}else if(e.target.closest('[data-mcancel]')){done=true;res(false);m.hide();}},{signal:ac.signal});
    wrap.addEventListener('hidden.bs.modal',()=>{ac.abort();if(!done)res(false);$('.modal-content',wrap).innerHTML='';},{once:true});
    m.show();
  });
}

/* ---------- view lifecycle ---------- */
const view=()=>$('#view');
let viewAC=null,rafs=[],timers=[],intervals=[],charts=[],camStream=null,camTimer=null;
const later=(fn,ms)=>{const t=setTimeout(fn,ms);timers.push(t);return t;};
const every=(fn,ms)=>{const t=setInterval(fn,ms);intervals.push(t);return t;};
function stopCamera(){
  if(camTimer){clearInterval(camTimer);camTimer=null;}
  if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null;}
  const v=$('#camVideo');if(v)v.srcObject=null;
}
/* charts whose canvas left the DOM are destroyed before new ones are made */
function purgeCharts(){
  charts=charts.filter(c=>{
    if(!document.body.contains(c.canvas)){try{c.destroy();}catch{}return false;}
    return true;
  });
}
function chartOn(cv,cfg){
  if(!window.Chart||!cv)return null;
  purgeCharts();
  const old=charts.find(c=>c.canvas===cv);
  if(old){try{old.destroy();}catch{}charts=charts.filter(c=>c!==old);}
  const c=new Chart(cv.getContext('2d'),cfg);charts.push(c);return c;
}
function cleanupView(){
  viewAC?.abort();
  rafs.forEach(cancelAnimationFrame);rafs=[];
  timers.forEach(clearTimeout);timers=[];
  intervals.forEach(clearInterval);intervals=[];
  charts.forEach(c=>{try{c.destroy();}catch{}});charts=[];
  stopCamera();closeDrawer();
}
function mount(html,init){
  cleanupView();viewAC=new AbortController();
  view().innerHTML=html;window.scrollTo({top:0,behavior:'instant'});
  $$('#view .rv').forEach((el,i)=>el.style.setProperty('--i',Math.min(i,14)));
  requestAnimationFrame(()=>requestAnimationFrame(()=>$$('#view .rv').forEach(el=>el.classList.add('in'))));
  init&&init(viewAC.signal);
}
function countUp(el,target,fmt){
  if(!el)return;
  if(reducedMotion()){el.textContent=fmt(target);return;}
  const t0=performance.now(),dur=950;
  const tick=t=>{const p=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-p,3);el.textContent=fmt(target*e);if(p<1)rafs.push(requestAnimationFrame(tick));};
  rafs.push(requestAnimationFrame(tick));
}

