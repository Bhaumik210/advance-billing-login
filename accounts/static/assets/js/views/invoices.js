/* ======================== assets/js/views/invoices.js ======================
   Invoice list (search · filter · sort · saved views · bulk · undo),
   the live builder (drag reorder, GST math, stock guards) and the preview.
=========================================================================== */
'use strict';

const uiInv={q:'',status:'all',sort:'date',dir:-1,page:1,sel:new Set()};
let draft=null,pendingPDF=null,justPaid=null;

function filteredInvoices(){
  let list=[...DB.invoices];
  const q=uiInv.q.trim().toLowerCase();
  if(q)list=list.filter(i=>(i.id+i.customerName).toLowerCase().includes(q));
  if(uiInv.status==='unpaid')list=list.filter(i=>i.status==='pending');
  else if(uiInv.status!=='all')list=list.filter(i=>statusOf(i)===uiInv.status);
  const dir=uiInv.dir;
  list.sort((a,b)=>{let r=0;switch(uiInv.sort){case'customer':r=a.customerName.localeCompare(b.customerName);break;case'total':r=a.total-b.total;break;case'status':r=statusOf(a).localeCompare(statusOf(b));break;case'id':r=a.id.localeCompare(b.id);break;default:r=a.date.localeCompare(b.date)||a.id.localeCompare(b.id);}return r*dir;});
  return list;
}

function vInvoices(){
  uiInv.sel=new Set();
  const chips=[['all','All'],['paid','Paid'],['pending','Pending'],['overdue','Overdue'],['unpaid','Unpaid']];
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Invoices</h2><div class="tiny dim">Every bill carries a verification QR generated at save time.</div></div>
    <button class="btn btn-grad" data-action="goto" data-route="#/invoices/new"><i class="bi bi-plus-lg me-2"></i>New Invoice</button>
  </div>
  <div class="glass rv">
    <div class="p-3 px-4 d-flex flex-wrap gap-2 align-items-center" style="border-bottom:1px solid var(--line)">
      <div class="position-relative" style="min-width:220px;flex:1;max-width:340px">
        <i class="bi bi-search position-absolute" style="left:12px;top:50%;transform:translateY(-50%);color:var(--dim);font-size:13px"></i>
        <input class="form-control ps-5" id="invQ" placeholder="Search ID or customer…" value="${esc(uiInv.q)}">
      </div>
      <div class="d-flex flex-wrap gap-2">${chips.map(([v,l])=>`<button class="chip${uiInv.status===v?' on':''}" data-action="inv-chip" data-val="${v}">${l}</button>`).join('')}</div>
      <div class="ms-auto d-flex flex-wrap gap-2 align-items-center" id="viewsRow"></div>
    </div>
    <div id="invBulk"></div>
    <div id="invTable"></div>
  </div>
  `,(signal)=>{
    renderViewsRow();renderInvTable();
    $('#invQ').addEventListener('input',debounce(e=>{uiInv.q=e.target.value;uiInv.page=1;renderInvTable();},160),{signal});
  });
}
function renderViewsRow(){
  const row=$('#viewsRow');if(!row)return;
  row.innerHTML=`<span class="tiny mono dim">VIEWS</span>`+DB.views.map(v=>`<span class="chip" data-action="view-apply" data-vid="${v.id}"><i class="bi bi-bookmark-star tiny"></i>${esc(v.name)}<i class="bi bi-x x" data-action="view-del" data-vid="${v.id}" title="Delete view"></i></span>`).join('')+`<button class="chip" data-action="view-save" title="Save current filters as a view"><i class="bi bi-plus"></i>Save view</button>`;
}
function renderInvBulk(){
  const box=$('#invBulk');if(!box)return;
  const n=uiInv.sel.size;
  box.innerHTML=n?`<div class="bulkbar"><span class="small2 fw-bold"><i class="bi bi-check2-square me-1" style="color:var(--vio3)"></i>${n} selected</span>
    <button class="btn btn-soft btn-xs" data-action="bulk-paid"><i class="bi bi-check2-circle me-1"></i>Mark paid</button>
    <button class="btn btn-danger-soft btn-xs" data-action="bulk-del" data-scope="inv"><i class="bi bi-trash3 me-1"></i>Delete</button>
    <button class="btn btn-ghost btn-xs ms-auto" data-action="bulk-clear" data-scope="inv">Clear</button></div>`:'';
}
function renderInvTable(){
  const box=$('#invTable');if(!box)return;
  const list=filteredInvoices(),size=8;
  uiInv.page=clamp(uiInv.page,1,Math.max(1,Math.ceil(list.length/size)));
  const rows=list.slice((uiInv.page-1)*size,uiInv.page*size);
  const allOn=rows.length&&rows.every(r=>uiInv.sel.has(r.id));
  box.innerHTML=rows.length?`<div class="table-scroll"><table class="tbl">
    <thead><tr>
      <th style="width:36px"><input type="checkbox" class="form-check-input" id="chkAllInv" data-scope="inv" ${allOn?'checked':''} aria-label="Select page"></th>
      <th class="sortable" data-action="sort" data-scope="inv" data-key="id">Invoice ${sortIcon(uiInv,'id')}</th>
      <th class="sortable" data-action="sort" data-scope="inv" data-key="customer">Customer ${sortIcon(uiInv,'customer')}</th>
      <th class="sortable" data-action="sort" data-scope="inv" data-key="date">Date ${sortIcon(uiInv,'date')}</th>
      <th class="sortable" data-action="sort" data-scope="inv" data-key="status">Status ${sortIcon(uiInv,'status')}</th>
      <th class="sortable text-end" data-action="sort" data-scope="inv" data-key="total">Total ${sortIcon(uiInv,'total')}</th>
      <th class="text-end">Actions</th></tr></thead>
    <tbody>${rows.map((i,ix)=>`<tr class="clickable row-in" style="animation-delay:${ix*40}ms" data-action="drawer-inv" data-id="${esc(i.id)}">
      <td data-stop><input type="checkbox" class="form-check-input" data-chk data-scope="inv" data-id="${esc(i.id)}" ${uiInv.sel.has(i.id)?'checked':''} aria-label="Select ${esc(i.id)}"></td>
      <td><span class="mono tiny">${esc(i.id)}</span><div class="tiny dim">${i.items.length} item${i.items.length>1?'s':''} · ${i.items.reduce((a,b)=>a+ +b.qty,0)} units</div></td>
      <td><div class="d-flex align-items-center gap-2"><span class="avatar sm a${(i.customerId.charCodeAt(1)%5)+1}">${esc(initials(i.customerName))}</span><div><div class="text-truncate" style="max-width:180px">${esc(i.customerName)}</div><div class="tiny dim">${esc(custById(i.customerId)?.city||'—')}</div></div></div></td>
      <td class="small2 mut">${fmtD(i.date)}<div class="tiny dim">due ${fmtD(i.due)}</div></td>
      <td>${stBadge(i)}</td>
      <td class="text-end num fw-bold">${money(i.total)}</td>
      <td class="text-end" data-stop>
        <button class="btn btn-ghost btn-xs" data-action="goto" data-route="#/invoices/${esc(i.id)}" title="Preview"><i class="bi bi-eye"></i></button>
        <button class="btn btn-ghost btn-xs" data-action="pdf-invoice" data-id="${esc(i.id)}" title="Download PDF"><i class="bi bi-file-earmark-pdf"></i></button>
        <button class="btn btn-danger-soft btn-xs" data-action="delete-invoice" data-id="${esc(i.id)}" title="Delete"><i class="bi bi-trash3"></i></button>
      </td></tr>`).join('')}</tbody></table></div>${pagerHTML(list.length,uiInv.page,size,'inv')}`
  :emptyHTML('bi-receipt',uiInv.q||uiInv.status!=='all'?'No invoices match your filters':'No invoices yet',`<button class="btn btn-grad btn-sm mt-2" data-action="goto" data-route="#/invoices/new"><i class="bi bi-plus-lg me-1"></i>Create your first QR-verified bill</button>`);
  renderInvBulk();
}

/* ---------- builder ---------- */
function blankItem(){return{productId:'',name:'',hsn:'',qty:1,rate:0,gstPct:DB.settings.defaultGst,discPct:0};}
function vInvoiceForm(editId){
  const editing=editId?invById(editId):null;
  if(editId&&!editing){toast('error','Invoice not found',esc(editId));location.hash='#/invoices';return;}
  draft=editing?{id:editing.id,customerId:editing.customerId,date:editing.date,due:editing.due,status:editing.status,notes:editing.notes,items:editing.items.map(it=>({...it}))}
               :{id:null,customerId:'',date:isoToday(),due:isoAdd(new Date(),15),status:'pending',notes:'',items:[blankItem()]};
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <a href="#/invoices" class="btn btn-ghost btn-xs"><i class="bi bi-arrow-left me-1"></i>Invoices</a>
    <h2 class="disp fw-bold mb-0 ms-1" style="font-size:22px">${editing?'Edit invoice':'New invoice'}</h2>
    <span class="mini-stat ms-auto"><i class="bi bi-hash" style="color:var(--vio3)"></i>${editing?esc(editing.id):'Will be saved as <b class="mono">'+esc(peekId())+'</b>'}</span>
  </div>
  <form id="invForm" novalidate>
  <div class="row g-3">
    <div class="col-xl-8 rv">
      <div class="glass card-pad mb-3" id="invHeadCard">
        <div class="row g-3">
          <div class="col-md-6">
            <label class="form-label" for="fCustomer">Customer *</label>
            <div class="d-flex gap-2">
              <select class="form-select" id="fCustomer" required>
                <option value="">Select customer…</option>
                ${DB.customers.map(c=>`<option value="${c.id}"${draft.customerId===c.id?' selected':''}>${esc(c.name)} — ${esc(c.city)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-soft flex-shrink-0" data-action="quick-customer" title="Register a new customer"><i class="bi bi-person-plus"></i></button>
            </div>
            <div class="invalid-feedback d-block" id="custErr" hidden>Pick a customer for this invoice.</div>
          </div>
          <div class="col-md-3"><label class="form-label" for="fDate">Invoice date *</label><input type="date" class="form-control" id="fDate" value="${draft.date}" required></div>
          <div class="col-md-3"><label class="form-label" for="fDue">Due date *</label><input type="date" class="form-control" id="fDue" value="${draft.due}" required><div class="invalid-feedback d-block" id="dueErr" hidden>Due date can't be before the invoice date.</div></div>
        </div>
      </div>
      <div class="glass card-pad">
        <div class="d-flex align-items-center gap-2 mb-3">
          <h3 class="card-title"><i class="bi bi-list-check"></i>Line items</h3>
          <span class="tiny dim d-none d-md-inline">drag <i class="bi bi-grip-vertical"></i> to reorder</span>
          <button type="button" class="btn btn-soft btn-sm ms-auto" data-action="add-row"><i class="bi bi-plus-lg me-1"></i>Add product</button>
        </div>
        <div class="item-head"><span></span><span>Product</span><span>Qty</span><span>Rate ₹</span><span>GST</span><span>Disc %</span><span class="text-end">Line total</span><span></span></div>
        <div id="rows"></div>
        <div class="invalid-feedback d-block mt-2" id="rowsErr" hidden></div>
        <div class="mt-3"><label class="form-label" for="fNotes">Notes on invoice</label><textarea class="form-control" id="fNotes" placeholder="Delivery, payment or warranty note…">${esc(draft.notes)}</textarea></div>
      </div>
    </div>
    <div class="col-xl-4 rv">
      <div class="glass card-pad" style="position:sticky;top:calc(var(--top) + 16px)">
        <h3 class="card-title mb-3"><i class="bi bi-calculator"></i>Live totals</h3>
        <label class="form-label" for="fStatus">Payment status</label>
        <select class="form-select mb-3" id="fStatus"><option value="pending"${draft.status==='pending'?' selected':''}>Pending</option><option value="paid"${draft.status==='paid'?' selected':''}>Paid</option></select>
        <div id="totPanel"></div>
        <div class="alert2 al-info mt-3 tiny"><i class="bi bi-qr-code"></i><span>A verification QR encoding ID, customer, items, date &amp; total is generated automatically when you save.</span></div>
        <div class="d-grid gap-2 mt-3">
          <button type="submit" class="btn btn-grad py-2"><i class="bi bi-check2-circle me-2"></i>${editing?'Update invoice':'Save invoice'}</button>
          <button type="button" class="btn btn-ghost" data-action="save-pdf"><i class="bi bi-file-earmark-pdf me-2"></i>Save &amp; download PDF</button>
        </div>
      </div>
    </div>
  </div>
  </form>
  `,(signal)=>{
    rebuildRows();recalc();
    const v=view();
    v.addEventListener('input',e=>{
      const row=e.target.closest('[data-row]');
      if(row){syncRow(row);recalc();}
      if(e.target.id==='fNotes')draft.notes=e.target.value;
    },{signal});
    v.addEventListener('change',e=>{
      if(e.target.id==='fCustomer'){draft.customerId=e.target.value;$('#custErr').hidden=true;e.target.classList.remove('is-invalid');}
      if(e.target.id==='fDate')draft.date=e.target.value;
      if(e.target.id==='fDue')draft.due=e.target.value;
      if(e.target.id==='fStatus')draft.status=e.target.value;
      const row=e.target.closest('[data-row]');
      if(row&&e.target.dataset.f==='product'){fillFromProduct(row);syncRow(row);recalc();}
      else if(row){syncRow(row);recalc();}
    },{signal});
    $('#invForm').addEventListener('submit',e=>{e.preventDefault();saveInvoice(false);},{signal});
    let dragIdx=null;
    v.addEventListener('dragstart',e=>{const h=e.target.closest('[data-row]');if(h){dragIdx=+h.dataset.idx;e.dataTransfer.effectAllowed='move';}},{signal});
    v.addEventListener('dragover',e=>{const r=e.target.closest('[data-row]');if(r&&dragIdx!==null){e.preventDefault();$$('.item-row').forEach(x=>x.classList.remove('drag-over'));r.classList.add('drag-over');}},{signal});
    v.addEventListener('drop',e=>{const r=e.target.closest('[data-row]');if(r&&dragIdx!==null){e.preventDefault();const to=+r.dataset.idx;const[moved]=draft.items.splice(dragIdx,1);draft.items.splice(to,0,moved);dragIdx=null;rebuildRows();recalc();toast('info','Line order updated');}},{signal});
    v.addEventListener('dragend',()=>{$$('.item-row').forEach(x=>x.classList.remove('drag-over'));dragIdx=null;},{signal});
  });
}
function rowHTML(it,idx){
  const p=prodById(it.productId);
  return `<div class="item-row" data-row data-idx="${idx}">
    <span class="drag-handle c-h" draggable="true" title="Drag to reorder"><i class="bi bi-grip-vertical"></i></span>
    <div class="c-p"><span class="m-lab">Product</span>
      <select class="form-select" data-f="product">
        <option value="">Choose product…</option>
        ${DB.products.map(x=>`<option value="${x.id}"${x.id===it.productId?' selected':''}>${esc(x.name)} · ${money(x.price)}</option>`).join('')}
      </select>
      <div class="stock-hint" data-hint>${p?`${p.stock} in stock · HSN ${p.hsn}`:'Rate, GST & HSN auto-fill from the catalog'}</div>
    </div>
    <div class="c-q"><span class="m-lab">Qty</span><input type="number" class="form-control" data-f="qty" min="1" step="1" value="${it.qty}" aria-label="Quantity"></div>
    <div class="c-r"><span class="m-lab">Rate ₹</span><input type="number" class="form-control" data-f="rate" min="0.01" step="0.01" value="${(+it.rate).toFixed(2)}" aria-label="Rate"></div>
    <div class="c-g"><span class="m-lab">GST</span><select class="form-select" data-f="gst" aria-label="GST rate">${[0,5,12,18,28].map(g=>`<option value="${g}"${+it.gstPct===g?' selected':''}>${g}%</option>`).join('')}</select></div>
    <div class="c-d"><span class="m-lab">Disc %</span><input type="number" class="form-control" data-f="disc" min="0" max="100" step="0.5" value="${it.discPct}" aria-label="Discount percent"></div>
    <div class="c-t"><span class="m-lab">Line total</span><span class="line-total num" data-line>₹0.00</span></div>
    <div class="c-x"><button type="button" class="btn btn-danger-soft btn-xs" data-action="del-row" data-idx="${idx}" title="Remove line" ${draft.items.length===1?'disabled':''}><i class="bi bi-x-lg"></i></button></div>
  </div>`;
}
function rebuildRows(){const box=$('#rows');if(box)box.innerHTML=draft.items.map((it,i)=>rowHTML(it,i)).join('');}
function syncRow(row){
  const idx=+row.dataset.idx,it=draft.items[idx];if(!it)return;
  it.productId=$('[data-f=product]',row).value;
  it.qty=Math.max(0,parseInt($('[data-f=qty]',row).value)||0);
  it.rate=Math.max(0,parseFloat($('[data-f=rate]',row).value)||0);
  it.gstPct=+$('[data-f=gst]',row).value;
  it.discPct=clamp(parseFloat($('[data-f=disc]',row).value)||0,0,100);
  const p=prodById(it.productId);if(p){it.name=p.name;it.hsn=p.hsn;}
}
function fillFromProduct(row){
  const p=prodById($('[data-f=product]',row).value),hint=$('[data-hint]',row);
  if(p){$('[data-f=rate]',row).value=p.price.toFixed(2);$('[data-f=gst]',row).value=String(p.gstPct);if(hint)hint.textContent=`${p.stock} in stock · HSN ${p.hsn}`;}
  else if(hint)hint.textContent='Rate, GST & HSN auto-fill from the catalog';
}
function recalc(){
  const t=totalsOf(draft.items);
  $$('#rows [data-row]').forEach(row=>{
    const it=draft.items[+row.dataset.idx];if(!it)return;
    const base=it.qty*it.rate,line=base*(1-it.discPct/100)*(1+it.gstPct/100);
    $('[data-line]',row).textContent=inr2.format(line);
    const p=prodById(it.productId),qtyEl=$('[data-f=qty]',row),hint=$('[data-hint]',row);
    const bad=p&&it.qty>p.stock;
    qtyEl.classList.toggle('is-invalid',!!bad);
    if(hint)hint.classList.toggle('bad',!!bad);
    if(p&&hint)hint.textContent=bad?`Only ${p.stock} in stock — reduce quantity`:`${p.stock} in stock · HSN ${p.hsn}`;
  });
  const panel=$('#totPanel');
  if(panel)panel.innerHTML=`
    <div class="tot-row"><span>Subtotal</span><span class="num">${inr2.format(t.sub)}</span></div>
    <div class="tot-row"><span>Discount</span><span class="num" style="color:#fda4af">− ${inr2.format(t.disc)}</span></div>
    <div class="tot-row"><span>CGST + SGST</span><span class="num">${inr2.format(t.gst)}</span></div>
    ${DB.settings.roundOff?`<div class="tot-row"><span>Round off</span><span class="num">${t.round>=0?'+':'−'} ${inr2.format(Math.abs(t.round))}</span></div>`:''}
    <div class="tot-row grand"><span>Grand total</span><span class="num">${money(t.total,!DB.settings.roundOff)}</span></div>
    <div class="tiny dim mt-1">${words(t.total)}</div>`;
}
function saveInvoice(andPDF){
  const errs=[],custSel=$('#fCustomer');
  if(!draft.customerId){custSel.classList.add('is-invalid');$('#custErr').hidden=false;errs.push('Choose a customer');}
  if(!draft.date)errs.push('Invoice date is required');
  if(!draft.due||draft.due<draft.date){$('#fDue').classList.add('is-invalid');$('#dueErr').hidden=false;errs.push('Due date is invalid');}
  else{$('#fDue').classList.remove('is-invalid');$('#dueErr').hidden=true;}
  const valid=draft.items.filter(it=>it.productId&&it.qty>0&&it.rate>0);
  const rowsErr=$('#rowsErr');
  if(!valid.length){rowsErr.hidden=false;rowsErr.textContent='Add at least one product with quantity and rate above zero.';errs.push('No valid line items');}
  else rowsErr.hidden=true;
  const over=draft.items.find(it=>{const p=prodById(it.productId);return p&&it.qty>p.stock;});
  if(over)errs.push(`“${over.name}” exceeds available stock`);
  if(errs.length){
    toast('error','Cannot save invoice',errs.map(esc).join(' · '));
    const card=$('#invHeadCard');
    if(card){card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');later(()=>card.classList.remove('shake'),500);}
    return;
  }
  draft.items=valid;
  const cust=custById(draft.customerId),t=totalsOf(draft.items);
  const cleanItems=draft.items.map(({productId,name,hsn,qty,rate,gstPct,discPct})=>({productId,name,hsn,qty,rate,gstPct,discPct}));
  let inv;
  if(draft.id){
    inv=invById(draft.id);
    inv.items.forEach(it=>{const p=prodById(it.productId);if(p)p.stock+=+it.qty;});
    Object.assign(inv,{customerId:cust.id,customerName:cust.name,date:draft.date,due:draft.due,status:draft.status,paidDate:draft.status==='paid'?(inv.paidDate||isoToday()):'',notes:draft.notes,items:cleanItems,sub:t.sub,disc:t.disc,gst:t.gst,total:t.total});
  }else{
    inv={id:commitId(),customerId:cust.id,customerName:cust.name,date:draft.date,due:draft.due,status:draft.status,paidDate:draft.status==='paid'?isoToday():'',notes:draft.notes,items:cleanItems,sub:t.sub,disc:t.disc,gst:t.gst,total:t.total,createdBy:me().email};
    DB.invoices.push(inv);
  }
  inv.qr=qrPayload(inv);
  cleanItems.forEach(it=>{const p=prodById(it.productId);if(p)p.stock=Math.max(0,p.stock-it.qty);});
  persist();
  toast('success',draft.id?'Invoice updated':'Invoice created',`${esc(inv.id)} · ${money(inv.total)} · QR generated`);
  if(andPDF)pendingPDF=inv.id;
  location.hash='#/invoices/'+inv.id;
}

/* ---------- preview ---------- */
function vInvoiceView(id){
  const inv=invById(id);
  if(!inv){mount(`<div class="glass empty rv"><i class="bi bi-search"></i><div class="fw-bold">Invoice “${esc(id)}” isn't in this workspace</div><button class="btn btn-grad btn-sm mt-3" data-action="goto" data-route="#/invoices">Back to invoices</button></div>`);return;}
  const pop=justPaid===id;justPaid=null;
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <a href="#/invoices" class="btn btn-ghost btn-xs"><i class="bi bi-arrow-left me-1"></i>Invoices</a>
    <h2 class="disp fw-bold mb-0 ms-1" style="font-size:22px">Preview · <span class="mono grad-text">${esc(inv.id)}</span></h2>
    <span class="ms-auto">${stBadge(inv)}</span>
  </div>
  <div class="row g-3">
    <div class="col-xl-4 order-xl-2 rv">
      <div class="inv-rail d-flex flex-xl-column flex-wrap gap-3" style="position:sticky;top:calc(var(--top) + 16px)">
        <div class="glass card-pad flex-fill">
          <div class="tiny mono dim mb-2">ACTIONS</div>
          <div class="d-grid gap-2">
            <button class="btn btn-grad" id="pdfBtn" data-action="pdf-invoice" data-id="${esc(inv.id)}"><i class="bi bi-file-earmark-pdf me-2"></i>Download PDF</button>
            <button class="btn btn-ghost" data-action="print-invoice" data-id="${esc(inv.id)}"><i class="bi bi-printer me-2"></i>Print</button>
            <button class="btn btn-ghost" data-action="qr-download" data-id="${esc(inv.id)}"><i class="bi bi-qr-code me-2"></i>QR PNG</button>
            ${inv.status!=='paid'?`<button class="btn btn-soft" data-action="mark-paid" data-id="${esc(inv.id)}"><i class="bi bi-check2-circle me-2"></i>Mark as paid</button>`:`<div class="alert2 al-ok tiny"><i class="bi bi-patch-check-fill"></i><span>Payment received on <b>${fmtD(inv.paidDate||inv.date)}</b>.</span></div>`}
            <div class="d-flex gap-2">
              <button class="btn btn-ghost flex-fill" data-action="goto" data-route="#/invoices/${esc(inv.id)}/edit"><i class="bi bi-pencil me-1"></i>Edit</button>
              <button class="btn btn-danger-soft flex-fill" data-action="delete-invoice" data-id="${esc(inv.id)}"><i class="bi bi-trash3 me-1"></i>Delete</button>
            </div>
          </div>
        </div>
        <div class="glass card-pad flex-fill">
          <div class="tiny mono dim mb-2">QR PAYLOAD · STORED AT SAVE</div>
          <div class="mono tiny p-2 rounded-3" style="background:rgba(139,92,246,.08);border:1px solid var(--line);word-break:break-all;color:#c4b5fd">${esc(inv.qr)}</div>
          <button class="btn btn-ghost btn-xs mt-2" data-action="copy" data-copy="${esc(inv.qr)}"><i class="bi bi-clipboard me-1"></i>Copy payload</button>
          <div class="tiny dim mt-2">Verify it on <a href="#/scan">Scan &amp; Verify</a> — the decoder matches this against the database.</div>
        </div>
      </div>
    </div>
    <div class="col-xl-8 order-xl-1 rv">
      <div class="paper-hint tiny dim mb-2 align-items-center gap-2"><i class="bi bi-arrows-move"></i>Swipe sideways to view the full A4 invoice</div>
      <div class="glass paper-shell">${invoiceDocHTML(inv,{pop})}</div>
    </div>
  </div>
  `,()=>{
    if(pendingPDF===id){pendingPDF=null;later(()=>downloadInvoicePDF(id,$('#pdfBtn')),350);}
  });
}
