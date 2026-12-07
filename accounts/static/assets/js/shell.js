/* =========================== assets/js/shell.js ===========================
   Sidebar · topbar · notifications · global search · detail drawer
   Shared table helpers used by every list screen.
=========================================================================== */
'use strict';

const NAV=[
  {sec:'Main',items:[{r:'dashboard',icon:'bi-grid-1x2',label:'Dashboard'}]},
  {sec:'Billing',items:[{r:'invoices',icon:'bi-receipt-cutoff',label:'Invoices',badge:'inv'},{r:'scan',icon:'bi-qr-code-scan',label:'Scan & Verify'}]},
  {sec:'Catalog',items:[{r:'products',icon:'bi-box-seam',label:'Products',dot:'low'},{r:'customers',icon:'bi-people',label:'Customers'}]},
  {sec:'Insights',items:[{r:'reports',icon:'bi-graph-up-arrow',label:'Reports',admin:true}]},
  {sec:'Account',items:[{r:'profile',icon:'bi-person-gear',label:'Profile & Settings'}]}
];
const ROUTE_META={dashboard:['Overview','Dashboard'],invoices:['Billing','Invoices'],'invoice-new':['Billing / Invoices','New Invoice'],'invoice-view':['Billing / Invoices','Invoice Preview'],'invoice-edit':['Billing / Invoices','Edit Invoice'],products:['Catalog','Products'],customers:['Catalog','Customers'],reports:['Insights','Reports'],scan:['Billing','Scan & Verify'],profile:['Account','Profile & Settings'],login:['Auth','Sign in'],register:['Auth','Create account'],forgot:['Auth','Password recovery']};

function updateShell(route){
  const sess=activeSession(),admin=sess?.role==='admin';
  $('#brandLogo').innerHTML=logoSVG(44);
  $('#sideNav').innerHTML=NAV.map(g=>{
    const items=g.items.filter(i=>!i.admin||admin);
    if(!items.length)return'';
    return `<div class="nav-sec">${g.sec}</div>`+items.map(i=>{
      const active=route===i.r||(i.r==='invoices'&&route.startsWith('invoice'));
      const badge=i.badge==='inv'?`<span class="nav-badge">${DB.invoices.length}</span>`:(i.dot==='low'&&lowStock().length?`<span class="nav-dot" title="${lowStock().length} low-stock items"></span>`:'');
      return `<a href="#/${i.r}" class="nav-link2${active?' active':''}" data-action="goto" data-route="#/${i.r}"><i class="bi ${i.icon}"></i>${i.label}${badge}</a>`;
    }).join('');
  }).join('');
  const m=me();
  $('#tbAvatar').textContent=initials(m.name);
  $('#tbName').textContent=m.name.split(' ')[0];
  $('#ddName').textContent=m.name;$('#ddEmail').textContent=m.email;
  const rc=$('#ddRole');rc.textContent=m.role;rc.className='role-chip role-'+m.role+' mt-1 d-inline-block';
  const meta=ROUTE_META[route]||['',''];$('#tbCrumb').textContent=meta[0];$('#tbTitle').textContent=meta[1];
  document.title=meta[1]+' · Advance Billing System with QR';
  fillNotifBadge();
}

/* ---------- notifications ---------- */
function notifItems(){
  const list=[];
  DB.invoices.filter(isOverdue).forEach(i=>list.push({id:'ov_'+i.id,icon:'bi-alarm',tone:'#fda4af',title:`${i.id} is overdue`,sub:`${i.customerName} · ${money(i.total)} · due ${fmtD(i.due)}`,route:'#/invoices/'+i.id}));
  lowStock().forEach(p=>list.push({id:'ls_'+p.id,icon:'bi-box-seam',tone:'#fcd34d',title:`${p.name} running low`,sub:`${p.stock} left · reorder at ${p.reorder}`,route:'#/products'}));
  const pend=DB.invoices.filter(i=>i.status==='pending'&&!isOverdue(i));
  if(pend.length)list.push({id:'pend_sum',icon:'bi-hourglass-split',tone:'#7dd3fc',title:`${pend.length} invoices awaiting payment`,sub:money(pend.reduce((a,b)=>a+b.total,0))+' outstanding',route:'#/invoices'});
  return list;
}
function fillNotifBadge(){const n=notifItems().filter(x=>!DB.ui.readNotifs.includes(x.id)).length;const b=$('#notifBadge');b.hidden=!n;b.textContent=n;}
function fillNotifs(){
  const items=notifItems();
  $('#notifList').innerHTML=items.length?items.map(x=>`<button class="dropdown-item" data-action="notif-item" data-nid="${x.id}" data-route="${x.route}"><i class="bi ${x.icon}" style="color:${x.tone}"></i><span><span class="d-block fw-bold small2" style="color:${DB.ui.readNotifs.includes(x.id)?'var(--dim)':'var(--txt)'}">${esc(x.title)}</span><span class="tiny dim">${esc(x.sub)}</span></span></button>`).join(''):`<div class="empty py-4"><i class="bi bi-stars"></i>All clear — nothing needs attention ✨</div>`;
}

/* ---------- global search ---------- */
function renderSearch(q){
  const pop=$('#gsPop');q=q.trim().toLowerCase();
  if(!q){pop.classList.remove('show');return;}
  const inv=DB.invoices.filter(i=>i.id.toLowerCase().includes(q)||i.customerName.toLowerCase().includes(q)).slice(-4).reverse();
  const cus=DB.customers.filter(c=>(c.name+c.email+c.phone+c.city).toLowerCase().includes(q)).slice(0,3);
  const pro=DB.products.filter(p=>(p.name+p.sku+p.category).toLowerCase().includes(q)).slice(0,3);
  let h='';
  if(inv.length)h+=`<div class="gs-group">Invoices</div>`+inv.map(i=>`<button class="gs-item" data-action="search-go" data-kind="inv" data-id="${esc(i.id)}"><i class="bi bi-receipt"></i><span class="mono tiny">${esc(i.id)}</span><span class="flex-grow-1 text-truncate">${esc(i.customerName)}</span><span class="num tiny mut">${money(i.total)}</span></button>`).join('');
  if(cus.length)h+=`<div class="gs-group">Customers</div>`+cus.map(c=>`<button class="gs-item" data-action="search-go" data-kind="cust" data-q="${esc(c.name)}"><i class="bi bi-person"></i><span class="flex-grow-1 text-truncate">${esc(c.name)}</span><span class="tiny dim">${esc(c.city)}</span></button>`).join('');
  if(pro.length)h+=`<div class="gs-group">Products</div>`+pro.map(p=>`<button class="gs-item" data-action="search-go" data-kind="prod" data-q="${esc(p.name)}"><i class="bi bi-box-seam"></i><span class="flex-grow-1 text-truncate">${esc(p.name)}</span><span class="num tiny mut">${money(p.price)}</span></button>`).join('');
  pop.innerHTML=h||`<div class="empty py-3 small2"><i class="bi bi-search" style="font-size:22px"></i>No matches for “${esc(q)}”</div>`;
  pop.classList.add('show');
}

/* ---------- detail drawer ---------- */
function openInvDrawer(id){
  const inv=invById(id);if(!inv)return;
  const qr=getQR(inv.qr,150);
  $('#invDrawer').innerHTML=`
  <div class="d-flex align-items-center gap-2 p-3 px-4" style="border-bottom:1px solid var(--line)">
    <div><div class="tiny mono dim">QUICK VIEW</div><div class="disp fw-bold">${esc(inv.id)}</div></div>
    <div class="ms-auto">${stBadge(inv)}</div>
    <button class="btn-close2 ms-2" data-action="drawer-close" aria-label="Close"><i class="bi bi-x-lg"></i></button>
  </div>
  <div class="drawer-body">
    <div class="d-flex align-items-center gap-3 mb-3">
      <span class="avatar a3">${esc(initials(inv.customerName))}</span>
      <div><div class="fw-bold">${esc(inv.customerName)}</div><div class="tiny dim">${fmtD(inv.date)} · due ${fmtD(inv.due)} · ${inv.items.length} item${inv.items.length>1?'s':''}</div></div>
    </div>
    <div class="glass card-pad mb-3">
      ${inv.items.map(it=>`<div class="d-flex justify-content-between gap-2 py-1 small2"><span class="text-truncate">${esc(it.name)} <span class="dim">× ${it.qty}</span></span><span class="num">${money(it.qty*it.rate*(1-it.discPct/100)*(1+it.gstPct/100),true)}</span></div>`).join('')}
      <div class="tot-row grand"><span>Total</span><span class="num">${money(inv.total,!DB.settings.roundOff)}</span></div>
    </div>
    <div class="text-center mb-3">
      ${qr?`<span class="qr-tile"><img src="${qr}" width="150" height="150" alt="Invoice QR"></span>`:`<div class="alert2 al-warn"><i class="bi bi-qr-code"></i>QR library offline — payload kept on record.</div>`}
      <div class="tiny dim mt-2 mono">Scan to verify · ${esc(inv.id)}</div>
    </div>
    <div class="d-grid gap-2">
      <button class="btn btn-grad" data-action="goto" data-route="#/invoices/${esc(inv.id)}"><i class="bi bi-eye me-2"></i>Open full preview</button>
      <div class="d-flex gap-2">
        <button class="btn btn-ghost flex-fill" data-action="pdf-invoice" data-id="${esc(inv.id)}"><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button>
        ${inv.status!=='paid'?`<button class="btn btn-soft flex-fill" data-action="mark-paid" data-id="${esc(inv.id)}"><i class="bi bi-check2-circle me-1"></i>Mark paid</button>`:''}
        <button class="btn btn-danger-soft flex-fill" data-action="delete-invoice" data-id="${esc(inv.id)}" aria-label="Delete"><i class="bi bi-trash3"></i></button>
      </div>
    </div>
  </div>`;
  $('#invDrawer').classList.add('open');$('#drawerScrim').classList.add('show');
}
function closeDrawer(){$('#invDrawer').classList.remove('open');$('#drawerScrim').classList.remove('show');}

/* ---------- shared table helpers ---------- */
function pagerHTML(total,page,size,scope){
  const pages=Math.max(1,Math.ceil(total/size));page=clamp(page,1,pages);
  const a=(page-1)*size+1,b=Math.min(total,page*size);
  let nums=[];
  if(pages<=7)nums=Array.from({length:pages},(_,i)=>i+1);
  else{nums=[1];if(page>3)nums.push('…');for(let p=Math.max(2,page-1);p<=Math.min(pages-1,page+1);p++)nums.push(p);if(page<pages-2)nums.push('…');nums.push(pages);}
  return `<div class="tbl-foot"><span>Showing <b class="text-white">${total?a:0}</b> to <b class="text-white">${b}</b> of <b class="text-white">${total}</b> entries</span>
  <div class="pager">
    <button class="pg-btn" data-action="page" data-scope="${scope}" data-page="${page-1}" ${page===1?'disabled':''}><i class="bi bi-chevron-left"></i></button>
    ${nums.map(n=>n==='…'?`<span class="pg-btn d-inline-flex align-items-center" style="border:0;background:none">…</span>`:`<button class="pg-btn${n===page?' on':''}" data-action="page" data-scope="${scope}" data-page="${n}">${n}</button>`).join('')}
    <button class="pg-btn" data-action="page" data-scope="${scope}" data-page="${page+1}" ${page===pages?'disabled':''}><i class="bi bi-chevron-right"></i></button>
  </div></div>`;
}
const sortIcon=(ui,key)=>ui.sort!==key?'<i class="bi bi-arrow-down-up"></i>':(ui.dir===1?'<i class="bi bi-caret-up-fill"></i>':'<i class="bi bi-caret-down-fill"></i>');
const emptyHTML=(icon,msg,cta='')=>`<div class="empty"><i class="bi ${icon}"></i><div class="fw-bold mb-1">${msg}</div>${cta}</div>`;
const catTile=(p,sm=true)=>`<span class="icon-tile ${CAT_HUE[CATS.indexOf(p.category)%6]}${sm?' sm':''}"><i class="bi ${CAT_ICON[p.category]||'bi-box-seam'}"></i></span>`;
