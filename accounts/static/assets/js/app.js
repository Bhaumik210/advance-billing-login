/* ============================= assets/js/app.js ============================
   Hash router · route guards · delegated actions · boot listeners.
   Loaded last so every view module and helper already exists.
=========================================================================== */
'use strict';

function parseHash(){
  const h=location.hash.replace(/^#\/?/,'');
  const [a,b,c]=h.split('/');
  if(!a)return{name:'dashboard'};
  if(a==='login')return{name:'login',role:b};
  if(a==='register')return{name:'register',role:b};
  if(a==='forgot')return{name:'forgot'};
  if(a==='invoices'){
    if(!b)return{name:'invoices'};
    if(b==='new')return{name:'invoice-new'};
    return c==='edit'?{name:'invoice-edit',id:decodeURIComponent(b)}:{name:'invoice-view',id:decodeURIComponent(b)};
  }
  if(['dashboard','products','customers','reports','scan','profile'].includes(a))return{name:a};
  return{name:'dashboard'};
}

let currentRoute='dashboard';
function render(){
  const r=parseHash();
  const pub=['login','register','forgot'].includes(r.name);
  const sess=activeSession();
  if(!pub&&!sess){
    if(DB.session){DB.session=null;persist();toast('warning','Session expired','Please sign in again.');}
    location.hash='#/login';return;
  }
  if(pub&&sess&&r.name==='login'){location.hash='#/dashboard';return;}
  if(r.name==='reports'&&sess.role!=='admin'){toast('error','Admin access required','Reports are restricted to Admin accounts.');location.hash='#/dashboard';return;}
  document.body.classList.toggle('auth-mode',pub);
  $('#pageFoot').style.display=pub?'none':'';
  currentRoute=r.name;
  if(!pub)updateShell(r.name);else document.title=(ROUTE_META[r.name]?.[1]||'Sign in')+' · Advance Billing System with QR';
  closeSidebar();$('#gsPop').classList.remove('show');
  switch(r.name){
    case'dashboard':vDashboard();break;
    case'invoices':vInvoices();break;
    case'invoice-new':vInvoiceForm(null);break;
    case'invoice-edit':vInvoiceForm(r.id);break;
    case'invoice-view':vInvoiceView(r.id);break;
    case'products':vProducts();break;
    case'customers':vCustomers();break;
    case'reports':vReports();break;
    case'scan':vScan();break;
    case'profile':vProfile();break;
    case'login':vLogin(r.role);break;
    case'register':vRegister(r.role);break;
    case'forgot':vForgot();break;
  }
}
const rerender=()=>render();
function closeSidebar(){$('#sidebar').classList.remove('open');$('#scrim').classList.remove('show');document.body.style.overflow='';}

/* ============================ ACTIONS ============================ */
const Actions={
  goto(el){closeSidebar();closeDrawer();const r=el.dataset.route;if(location.hash===r)rerender();else location.hash=r;},
  burger(){const s=$('#sidebar'),open=!s.classList.contains('open');s.classList.toggle('open',open);$('#scrim').classList.toggle('show',open);document.body.style.overflow=open?'hidden':'';},
  async logout(){
    try{
      await djangoRequest('/logout/',{method:'POST'});
    }catch(error){
      console.error('Django logout request failed:',error);
    }
    DB.session=null;
    persist();
    closeDrawer();
    toast('info','Signed out','See you next time.');
    location.hash='#/login';
  },
  'goto-low'(){uiProd.low=true;uiProd.cat='all';uiProd.q='';uiProd.page=1;if(currentRoute==='products')rerender();else location.hash='#/products';},
  'rev-range'(el){$$('#revRange .chip').forEach(c=>c.classList.remove('on'));el.classList.add('on');buildRevChart(+el.dataset.range);},
  'drawer-inv'(el,e){if(e&&e.target.closest('[data-stop],input,select,button,a')&&!e.target.closest('[data-action="drawer-inv"]'))return;openInvDrawer(el.dataset.id);},
  'drawer-close'(){closeDrawer();},
  'pdf-invoice'(el){downloadInvoicePDF(el.dataset.id,el.closest('button'));},
  'print-invoice'(el){const inv=invById(el.dataset.id);if(inv)printHTML(invoiceDocHTML(inv));},
  'qr-download'(el){const inv=invById(el.dataset.id);if(!inv)return;const url=getQR(inv.qr,480);if(url){dlDataURL(url,inv.id+'-QR.png');toast('success','QR PNG downloaded');}else toast('error','QR library unavailable');},
  'mark-paid'(el){
    const inv=invById(el.dataset.id);if(!inv||inv.status==='paid')return;
    const prev={status:inv.status,paidDate:inv.paidDate};
    inv.status='paid';inv.paidDate=isoToday();inv.qr=qrPayload(inv);persist();justPaid=inv.id;
    closeDrawer();
    toast('success','Payment recorded',`${esc(inv.id)} · ${money(inv.total)}`,{action:{label:'Undo',fn(){inv.status=prev.status;inv.paidDate=prev.paidDate;inv.qr=qrPayload(inv);persist();rerender();toast('info','Payment reverted');}}});
    rerender();
  },
  async 'delete-invoice'(el){
    const id=el.dataset.id,inv=invById(id);if(!inv)return;
    const ok=await confirmDlg({title:'Delete invoice?',body:`<b class="mono">${esc(id)}</b> for <b>${esc(inv.customerName)}</b> (${money(inv.total)}) will be removed. Stock is not restocked. You can undo for a few seconds.`,ok:'Delete invoice'});
    if(!ok)return;
    const idx=DB.invoices.indexOf(inv);DB.invoices.splice(idx,1);uiInv.sel.delete(id);persist();closeDrawer();
    toast('warning','Invoice deleted',esc(id),{action:{label:'Undo',fn(){DB.invoices.splice(Math.min(idx,DB.invoices.length),0,inv);persist();rerender();toast('success','Invoice restored',esc(id));}}});
    if(currentRoute==='invoice-view')location.hash='#/invoices';else rerender();
  },
  page(el){
    const s=el.dataset.scope,p=+el.dataset.page;
    if(s==='inv'){uiInv.page=p;renderInvTable();}
    else if(s==='prod'){uiProd.page=p;renderProdTable();}
    else if(s==='cust'){uiCust.page=p;renderCustTable();}
    else if(s==='rep'){uiRep.page=p;renderReportTable();}
  },
  sort(el){
    const s=el.dataset.scope,k=el.dataset.key,ui=s==='inv'?uiInv:s==='prod'?uiProd:uiCust;
    if(ui.sort===k)ui.dir*=-1;else{ui.sort=k;ui.dir=k==='date'||k==='total'||k==='billed'?-1:1;}
    ui.page=1;s==='inv'?renderInvTable():s==='prod'?renderProdTable():renderCustTable();
  },
  'inv-chip'(el){uiInv.status=el.dataset.val;uiInv.page=1;$$('[data-action="inv-chip"]').forEach(c=>c.classList.toggle('on',c===el));renderInvTable();},
  'low-toggle'(el){uiProd.low=!uiProd.low;uiProd.page=1;el.classList.toggle('on',uiProd.low);renderProdTable();},
  'view-apply'(el){const v=DB.views.find(x=>x.id===el.dataset.vid);if(!v)return;Object.assign(uiInv,{q:v.f.q,status:v.f.status,sort:v.f.sort,dir:v.f.dir,page:1});toast('info','View applied',esc(v.name));rerender();},
  'view-del'(el,e){e.stopPropagation();const v=DB.views.find(x=>x.id===el.dataset.vid);DB.views=DB.views.filter(x=>x.id!==el.dataset.vid);persist();renderViewsRow();toast('warning','Saved view removed',esc(v?.name||''));},
  'view-save'(){
    openModal({title:'Save current view',
      body:`<div class="small2 mut mb-2">Captures search “${esc(uiInv.q)||'—'}”, status <b>${esc(uiInv.status)}</b> and sort <b>${esc(uiInv.sort)}</b>.</div><label class="form-label">View name</label><input class="form-control" id="viewName" placeholder="e.g. Big unpaid bills" maxlength="28">`,
      footer:`<button class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button><button class="btn btn-grad" id="viewSaveBtn"><i class="bi bi-bookmark-plus me-1"></i>Save view</button>`,
      onMount(signal){
        $('#viewName').focus();
        const save=()=>{const n=$('#viewName').value.trim();if(!n){$('#viewName').classList.add('is-invalid');return;}DB.views.push({id:'v'+uid(),name:n,f:{q:uiInv.q,status:uiInv.status,sort:uiInv.sort,dir:uiInv.dir}});persist();closeModal();renderViewsRow();toast('success','View saved',esc(n));};
        $('#viewSaveBtn').addEventListener('click',save,{signal});
        $('#viewName').addEventListener('keydown',e=>{if(e.key==='Enter')save();},{signal});
      }});
  },
  'add-row'(){draft.items.push(blankItem());rebuildRows();recalc();const rows=$$('#rows [data-row]');rows[rows.length-1]?.querySelector('select')?.focus();},
  'del-row'(el){if(draft.items.length<=1)return;draft.items.splice(+el.dataset.idx,1);rebuildRows();recalc();},
  'quick-customer'(){
    customerModal(null,saved=>{
      const sel=$('#fCustomer');
      if(sel){
        sel.innerHTML=`<option value="">Select customer…</option>`+DB.customers.map(c=>`<option value="${c.id}"${c.id===saved.id?' selected':''}>${esc(c.name)} — ${esc(c.city)}</option>`).join('');
        draft.customerId=saved.id;$('#custErr').hidden=true;sel.classList.remove('is-invalid');
      }
    });
  },
  'save-pdf'(){saveInvoice(true);},
  'prod-new'(){productModal(null);},
  'prod-edit'(el){productModal(el.dataset.id);},
  async 'prod-del'(el){
    const p=prodById(el.dataset.id);if(!p)return;
    const ok=await confirmDlg({title:'Delete product?',body:`<b>${esc(p.name)}</b> will be removed from the catalog. Existing invoices keep their line-item records.`,ok:'Delete product'});
    if(!ok)return;
    const idx=DB.products.indexOf(p);DB.products.splice(idx,1);uiProd.sel.delete(p.id);persist();
    toast('warning','Product deleted',esc(p.name),{action:{label:'Undo',fn(){DB.products.splice(Math.min(idx,DB.products.length),0,p);persist();rerender();toast('success','Product restored');}}});
    rerender();
  },
  restock(el){const p=prodById(el.dataset.id);if(!p)return;p.stock+=25;persist();toast('success','Stock added',`${esc(p.name)} → ${p.stock} units`);rerender();},
  'cust-new'(){customerModal(null);},
  'cust-edit'(el){customerModal(el.dataset.id);},
  async 'cust-del'(el){
    const c=custById(el.dataset.id);if(!c)return;const b=custBilled(c.id);
    const ok=await confirmDlg({title:'Delete customer?',body:`<b>${esc(c.name)}</b> will be removed.${b.n?` Their <b>${b.n} invoice${b.n>1?'s':''}</b> stay on record with the name snapshot.`:''}`,ok:'Delete customer'});
    if(!ok)return;
    const idx=DB.customers.indexOf(c);DB.customers.splice(idx,1);uiCust.sel.delete(c.id);persist();
    toast('warning','Customer deleted',esc(c.name),{action:{label:'Undo',fn(){DB.customers.splice(Math.min(idx,DB.customers.length),0,c);persist();rerender();toast('success','Customer restored');}}});
    rerender();
  },
  async 'bulk-del'(el){
    const s=el.dataset.scope;
    const map={inv:[uiInv,DB.invoices,'invoice'],prod:[uiProd,DB.products,'product'],cust:[uiCust,DB.customers,'customer']};
    const [ui,arr,label]=map[s],n=ui.sel.size;if(!n)return;
    const ok=await confirmDlg({title:`Delete ${n} ${label}${n>1?'s':''}?`,body:`Selected ${label}s will be removed together. You can undo right after.`,ok:`Delete ${n}`});
    if(!ok)return;
    const snap=[...arr].map((rec,i)=>({rec,i})).filter(x=>ui.sel.has(x.rec.id));
    snap.slice().reverse().forEach(x=>arr.splice(x.i,1));
    ui.sel.clear();persist();
    toast('warning',`${n} ${label}${n>1?'s':''} deleted`,'',{action:{label:'Undo',fn(){snap.forEach(x=>arr.splice(Math.min(x.i,arr.length),0,x.rec));persist();rerender();toast('success','Restored');}}});
    rerender();
  },
  'bulk-clear'(el){const s=el.dataset.scope;(s==='inv'?uiInv:s==='prod'?uiProd:uiCust).sel.clear();s==='inv'?renderInvTable():s==='prod'?renderProdTable():renderCustTable();},
  'bulk-paid'(){
    let n=0;
    DB.invoices.forEach(i=>{if(uiInv.sel.has(i.id)&&i.status!=='paid'){i.status='paid';i.paidDate=isoToday();i.qr=qrPayload(i);n++;}});
    uiInv.sel.clear();persist();toast('success',`${n} invoice${n!==1?'s':''} marked paid`);renderInvTable();
  },
  'range-preset'(el){
    const t=new Date();let f,to=isoToday();
    switch(el.dataset.preset){
      case'month':f=iso(new Date(t.getFullYear(),t.getMonth(),1));break;
      case'last':f=iso(new Date(t.getFullYear(),t.getMonth()-1,1));to=iso(new Date(t.getFullYear(),t.getMonth(),0));break;
      case'30':f=isoAdd(t,-29);break;
      case'all':f=DB.invoices.reduce((a,b)=>a<b.date?a:b.date,isoToday());break;
    }
    $('#repFrom').value=f;$('#repTo').value=to;genReport();
  },
  'report-pdf'(el){if(!uiRep.data){toast('warning','Generate a report first');return;}buildPDF(reportSheetHTML(),`ABS-Report_${uiRep.data.from}_to_${uiRep.data.to}.pdf`,el.closest('button'));},
  'scan-browse'(){$('#qrFile')?.click();},
  'scan-clear'(){
    stopCamera();
    const cw=$('#camWrap'),dw=$('#dzWrap');if(cw)cw.hidden=true;if(dw)dw.hidden=false;
    const cb=$('#camBtn');if(cb)cb.innerHTML='<i class="bi bi-camera-video me-1"></i>Use camera';
    const pv=$('#upPreview');if(pv){pv.hidden=true;pv.src='';}
    const nm=$('#upName');if(nm)nm.textContent='';
    const sr=$('#scanResult');if(sr)sr.innerHTML='';
    const sd=$('#sampleDl');if(sd)sd.hidden=true;
  },
  async 'scan-cam'(el){
    if(camStream){stopCamera();$('#camWrap').hidden=true;$('#dzWrap').hidden=false;el.innerHTML='<i class="bi bi-camera-video me-1"></i>Use camera';return;}
    if(!navigator.mediaDevices?.getUserMedia){toast('error','Camera unavailable','This browser/context blocks camera access — upload an image instead.');return;}
    if(!window.jsQR){toast('error','Decoder unavailable');return;}
    try{
      camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
      $('#dzWrap').hidden=true;$('#camWrap').hidden=false;el.innerHTML='<i class="bi bi-camera-video-off me-1"></i>Stop camera';
      const v=$('#camVideo');v.srcObject=camStream;await v.play();
      const cv=document.createElement('canvas');
      camTimer=setInterval(()=>{
        if(!v.videoWidth||v.readyState<2)return;
        cv.width=v.videoWidth;cv.height=v.videoHeight;
        const cx=cv.getContext('2d');cx.drawImage(v,0,0);
        const code=jsQR(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height);
        if(code?.data){
          stopCamera();$('#camWrap').hidden=true;$('#dzWrap').hidden=false;
          const cb=$('#camBtn');if(cb)cb.innerHTML='<i class="bi bi-camera-video me-1"></i>Use camera';
          handleDecoded(code.data);
        }
      },280);
    }catch{stopCamera();toast('error','Camera permission denied','Upload a QR image instead — same verification pipeline.');}
  },
  async 'scan-sample'(el){
    const inv=invById(el.dataset.id);if(!inv)return;
    if(!window.jsQR||!window.QRCode){toast('error','QR libraries unavailable','Check your connection and reload.');return;}
    const cv=await sampleCanvasFor(inv),url=cv.toDataURL('image/png');
    const pv=$('#upPreview');if(pv){pv.src=url;pv.hidden=false;}
    const nm=$('#upName');if(nm)nm.textContent='test-'+inv.id+'.png (generated)';
    const sd=$('#sampleDl');if(sd){sd.href=url;sd.hidden=false;sd.download='sample-'+inv.id+'.png';}
    const cx=cv.getContext('2d');
    const code=jsQR(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height);
    handleDecoded(code?.data);
  },
  'fill-demo'(el){
    const r=el.dataset.role,f=$('#loginForm');if(!f)return;
    f.elements.role.value=r;
    $$('[data-action="auth-tab"][data-form="login"]').forEach(b=>b.classList.toggle('on',b.dataset.role===r));
    f.elements.email.value=r==='admin'?'admin@advancebilling.in':'priya@advancebilling.in';
    f.elements.pass.value=r==='admin'?'admin123':'distro123';
    f.querySelector('button[type=submit]').innerHTML=`<i class="bi bi-box-arrow-in-right me-2"></i>Sign in as ${r==='admin'?'Admin':'Distributor'}`;
    toast('info','Demo credentials filled','Hit sign in to continue.');
  },
  'auth-tab'(el){
    const r=el.dataset.role,f=el.dataset.form;
    if(f==='login'){
      const cur=$('#loginForm'),em=cur?.elements.email.value||'',pw=cur?.elements.pass.value||'';
      vLogin(r);const nf=$('#loginForm');nf.elements.email.value=em;nf.elements.pass.value=pw;
    }else vRegister(r);
  },
  'toggle-pass'(el){const inp=document.getElementById(el.dataset.target);if(!inp)return;const show=inp.type==='password';inp.type=show?'text':'password';el.innerHTML=`<i class="bi bi-eye${show?'-slash':''}"></i>`;},
  'forgot-back'(){if(otpState?._expTimer)clearInterval(otpState._expTimer);otpState=null;fgStep1(viewAC.signal);},
  'otp-resend'(){
    if(!otpState||otpState.cooldown>Date.now())return;
    if(otpState._expTimer)clearInterval(otpState._expTimer);
    const u=DB.users.find(x=>x.email===otpState.email);
    sendOTP(u);otpState.cooldown=Date.now()+30e3;
    fgStep2(viewAC.signal);
    const btn=$('#otpResend');btn.disabled=true;
    otpState._cdTimer=every(()=>{
      const left=Math.ceil((otpState.cooldown-Date.now())/1000);
      if(left<=0){btn.disabled=false;btn.innerHTML='<i class="bi bi-arrow-repeat me-1"></i>Resend OTP';}
      else btn.innerHTML=`<i class="bi bi-hourglass me-1"></i>Resend in ${left}s`;
    },500);
  },
  copy(el){copyText(el.dataset.copy);},
  'export-json'(){
    const blob=new Blob([JSON.stringify(DB,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    dlDataURL(url,`advance-billing-backup-${isoToday()}.json`);
    setTimeout(()=>URL.revokeObjectURL(url),4000);
    toast('success','Workspace exported','JSON backup downloaded.');
  },
  async 'reset-data'(){
    const ok=await confirmDlg({title:'Reset demo workspace?',body:'All local changes — invoices, products, customers, users and settings — will be replaced with fresh seed data. You will be signed out.',ok:'Reset everything'});
    if(!ok)return;
    if(storageOK)localStorage.removeItem(LS);
    DB=seed();DB.session=null;persist();
    toast('success','Demo data restored','Sign in with the demo credentials.');
    location.hash='#/login';rerender();
  },
  'toast-close'(el){dismissToast(el.dataset.tid);},
  'toast-act'(el){const fn=toastActs.get(el.dataset.tid);dismissToast(el.dataset.tid);fn&&fn();},
  'notif-item'(el){
    const id=el.dataset.nid;
    if(!DB.ui.readNotifs.includes(id)){DB.ui.readNotifs.push(id);persist();}
    fillNotifBadge();bootstrap.Dropdown.getInstance($('#notifBtn'))?.hide();Actions.goto(el);
  },
  'notifs-read'(){DB.ui.readNotifs=notifItems().map(x=>x.id);persist();fillNotifs();fillNotifBadge();toast('info','Notifications cleared');},
  'search-go'(el){
    $('#gsPop').classList.remove('show');$('#gs').value='';
    const k=el.dataset.kind;
    if(k==='inv')location.hash='#/invoices/'+el.dataset.id;
    else if(k==='cust'){uiCust.q=el.dataset.q;uiCust.page=1;if(currentRoute==='customers')rerender();else location.hash='#/customers';}
    else{uiProd.q=el.dataset.q;uiProd.page=1;uiProd.low=false;uiProd.cat='all';if(currentRoute==='products')rerender();else location.hash='#/products';}
  }
};

/* ============================== BOOT ============================== */
(function boot(){
  DB=load();
  if(!DB||!DB.users||!DB.settings){DB=seed();persist();}
  DB.ui=DB.ui||{readNotifs:[]};
  DB.ui.readNotifs=DB.ui.readNotifs||[];
  if(!storageOK)setTimeout(()=>toast('warning','Storage unavailable','Running in memory — changes won\'t persist across reloads.'),800);

  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-action]');
    if(!el)return;
    const fn=Actions[el.dataset.action];
    if(fn){if(el.tagName==='A')e.preventDefault();fn(el,e);}
  });
  document.addEventListener('change',e=>{
    const t=e.target;
    if(t.matches('[data-chk]')){
      const ui=t.dataset.scope==='inv'?uiInv:t.dataset.scope==='prod'?uiProd:uiCust;
      t.checked?ui.sel.add(t.dataset.id):ui.sel.delete(t.dataset.id);
      t.dataset.scope==='inv'?renderInvBulk():t.dataset.scope==='prod'?renderProdTable():renderCustTable();
    }
    if(t.id==='chkAllInv'||t.id==='chkAllProd'||t.id==='chkAllCust'){
      const s=t.dataset.scope,ui=s==='inv'?uiInv:s==='prod'?uiProd:uiCust;
      const list=s==='inv'?filteredInvoices():s==='prod'?filteredProducts():filteredCustomers();
      const rows=list.slice((ui.page-1)*8,ui.page*8);
      rows.forEach(r=>t.checked?ui.sel.add(r.id):ui.sel.delete(r.id));
      s==='inv'?renderInvTable():s==='prod'?renderProdTable():renderCustTable();
    }
  });
  window.addEventListener('hashchange',render);
  window.addEventListener('scroll',()=>$('#topbar').classList.toggle('scrolled',window.scrollY>8),{passive:true});
  window.addEventListener('resize',()=>{if(innerWidth>=992)closeSidebar();});
  window.addEventListener('storage',e=>{if(e.key===LS&&e.newValue){try{DB=JSON.parse(e.newValue);render();}catch{}}});
  window.addEventListener('afterprint',()=>{document.body.classList.remove('print-mode');$('#printRoot').innerHTML='';});
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.body.classList.contains('auth-mode')){e.preventDefault();$('#gs').focus();}
    if(e.key==='Escape'){$('#gsPop').classList.remove('show');closeSidebar();closeDrawer();}
  });

  const gs=$('#gs');
  gs.addEventListener('input',debounce(()=>renderSearch(gs.value),140));
  gs.addEventListener('focus',()=>{if(gs.value.trim())renderSearch(gs.value);});
  gs.addEventListener('blur',()=>setTimeout(()=>$('#gsPop').classList.remove('show'),160));
  $('#gsPop').addEventListener('pointerdown',e=>e.preventDefault());
  $('#notifBtn').addEventListener('show.bs.dropdown',fillNotifs);

  (async()=>{
    try{
      const {data}=await djangoRequest('/api/auth/session/');

      if(!data?.ok||!data.user||!['admin','distributor'].includes(data.user.role)){
        throw new Error('Invalid session.');
      }

      const u=data.user;
      const user={
        id:'django-'+(u.username||u.email),
        email:u.email,
        name:u.name||u.username||u.email,
        role:u.role,
        phone:u.phone||'',
        business:u.business||'',
        address:u.address||'',
        city:u.city||'',
        state:u.state||'',
        gstin:u.gstin||''
      };

      DB.users=DB.users.filter(
        x=>x.email.toLowerCase()!==user.email.toLowerCase()
      );
      DB.users.push(user);
      DB.session={
        email:user.email,
        role:user.role,
        exp:Date.now()+30*864e5
      };
      persist();

    }catch(error){
      DB.session=null;
      persist();
    }

    if(!location.hash){
      location.hash=activeSession()?'#/dashboard':'#/login';
    }else{
      render();
    }

    if(activeSession()&&!sessionStorage.getItem('abs_welcomed')){
      sessionStorage.setItem('abs_welcomed','1');
      setTimeout(()=>{
        toast('success','Welcome back, '+me().name.split(' ')[0]+'!',
          'Your Django account session is active.');
      },900);
    }
  })();
})();