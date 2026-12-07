/* ========================= assets/js/views/catalog.js ======================
   Products and Customers — CRUD, search, filter, sort, pagination,
   bulk selection and undo.
=========================================================================== */
'use strict';

/* ---------- products ---------- */
const uiProd={q:'',cat:'all',low:false,sort:'name',dir:1,page:1,sel:new Set()};
function filteredProducts(){
  let list=[...DB.products];const q=uiProd.q.trim().toLowerCase();
  if(q)list=list.filter(p=>(p.name+p.sku+p.category+p.hsn).toLowerCase().includes(q));
  if(uiProd.cat!=='all')list=list.filter(p=>p.category===uiProd.cat);
  if(uiProd.low)list=list.filter(p=>p.stock<=p.reorder);
  list.sort((a,b)=>{let r=0;switch(uiProd.sort){case'price':r=a.price-b.price;break;case'stock':r=a.stock-b.stock;break;default:r=a.name.localeCompare(b.name);}return r*uiProd.dir;});
  return list;
}
function vProducts(){
  uiProd.sel=new Set();
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Products</h2><div class="tiny dim">Catalog with GST rates, HSN codes and reorder points — feeds the invoice builder.</div></div>
    <button class="btn btn-grad" data-action="prod-new"><i class="bi bi-plus-lg me-2"></i>Add Product</button>
  </div>
  <div class="glass rv">
    <div class="p-3 px-4 d-flex flex-wrap gap-2 align-items-center" style="border-bottom:1px solid var(--line)">
      <div class="position-relative" style="min-width:200px;flex:1;max-width:320px">
        <i class="bi bi-search position-absolute" style="left:12px;top:50%;transform:translateY(-50%);color:var(--dim);font-size:13px"></i>
        <input class="form-control ps-5" id="prodQ" placeholder="Search name, SKU, HSN…" value="${esc(uiProd.q)}">
      </div>
      <select class="form-select" id="prodCat" style="width:auto"><option value="all">All categories</option>${CATS.map(c=>`<option${uiProd.cat===c?' selected':''}>${c}</option>`).join('')}</select>
      <button class="chip${uiProd.low?' on':''}" data-action="low-toggle"><i class="bi bi-exclamation-triangle tiny"></i>Low stock (${lowStock().length})</button>
    </div>
    <div id="prodBulk"></div><div id="prodTable"></div>
  </div>
  `,(signal)=>{
    renderProdTable();
    $('#prodQ').addEventListener('input',debounce(e=>{uiProd.q=e.target.value;uiProd.page=1;renderProdTable();},160),{signal});
    $('#prodCat').addEventListener('change',e=>{uiProd.cat=e.target.value;uiProd.page=1;renderProdTable();},{signal});
  });
}
function renderProdTable(){
  const box=$('#prodTable');if(!box)return;
  const list=filteredProducts(),size=8;
  uiProd.page=clamp(uiProd.page,1,Math.max(1,Math.ceil(list.length/size)));
  const rows=list.slice((uiProd.page-1)*size,uiProd.page*size);
  const allOn=rows.length&&rows.every(r=>uiProd.sel.has(r.id));
  box.innerHTML=rows.length?`<div class="table-scroll"><table class="tbl">
    <thead><tr><th style="width:36px"><input type="checkbox" class="form-check-input" id="chkAllProd" data-scope="prod" ${allOn?'checked':''} aria-label="Select page"></th>
    <th class="sortable" data-action="sort" data-scope="prod" data-key="name">Product ${sortIcon(uiProd,'name')}</th><th>Category</th><th>HSN</th>
    <th class="sortable text-end" data-action="sort" data-scope="prod" data-key="price">Price ${sortIcon(uiProd,'price')}</th><th>GST</th>
    <th class="sortable" data-action="sort" data-scope="prod" data-key="stock">Stock ${sortIcon(uiProd,'stock')}</th><th class="text-end">Actions</th></tr></thead>
    <tbody>${rows.map((p,ix)=>{const low=p.stock<=p.reorder;return `<tr class="row-in" style="animation-delay:${ix*40}ms">
      <td><input type="checkbox" class="form-check-input" data-chk data-scope="prod" data-id="${p.id}" ${uiProd.sel.has(p.id)?'checked':''} aria-label="Select ${esc(p.name)}"></td>
      <td><div class="d-flex align-items-center gap-2">${catTile(p)}<div><div class="fw-bold text-truncate" style="max-width:220px">${esc(p.name)}</div><div class="tiny dim mono">${esc(p.sku)} · per ${esc(p.unit)}</div></div></div></td>
      <td><span class="cat-chip">${esc(p.category)}</span></td>
      <td class="mono tiny mut">${esc(p.hsn)}</td>
      <td class="text-end num fw-bold">${money(p.price,true)}</td>
      <td><span class="cat-chip" style="background:rgba(232,121,249,.1);color:#f0abfc;border-color:rgba(232,121,249,.3)">${p.gstPct}%</span></td>
      <td><div class="d-flex align-items-center gap-2"><div class="stockbar"><i style="width:${clamp(p.stock/Math.max(p.reorder*3,1)*100,4,100)}%;background:${low?'linear-gradient(90deg,#fb7185,#fbbf24)':'linear-gradient(90deg,#34d399,#38bdf8)'}"></i></div><span class="num small2 ${low?'text-warning':''}">${p.stock}</span>${low?'<span class="st st-overdue" style="font-size:9.5px;padding:1px 8px">LOW</span>':''}</div></td>
      <td class="text-end"><button class="btn btn-ghost btn-xs" data-action="prod-edit" data-id="${p.id}" title="Edit"><i class="bi bi-pencil"></i></button> <button class="btn btn-danger-soft btn-xs" data-action="prod-del" data-id="${p.id}" title="Delete"><i class="bi bi-trash3"></i></button></td>
    </tr>`;}).join('')}</tbody></table></div>${pagerHTML(list.length,uiProd.page,size,'prod')}`
  :emptyHTML('bi-box-seam','No products match',`<button class="btn btn-grad btn-sm mt-2" data-action="prod-new"><i class="bi bi-plus-lg me-1"></i>Add a product</button>`);
  const bulk=$('#prodBulk'),n=uiProd.sel.size;
  bulk.innerHTML=n?`<div class="bulkbar"><span class="small2 fw-bold">${n} selected</span><button class="btn btn-danger-soft btn-xs" data-action="bulk-del" data-scope="prod"><i class="bi bi-trash3 me-1"></i>Delete</button><button class="btn btn-ghost btn-xs ms-auto" data-action="bulk-clear" data-scope="prod">Clear</button></div>`:'';
}
function productModal(id,onSaved){
  const p=id?prodById(id):null;
  openModal({title:p?`Edit product · <span class="mono tiny">${esc(p.sku)}</span>`:'Add product',lg:true,
    body:`<form id="prodForm" novalidate><div class="row g-3">
      <div class="col-md-8"><label class="form-label">Product name *</label><input class="form-control" name="name" value="${esc(p?.name||'')}" placeholder="e.g. Thermal Receipt Printer T80" required><div class="invalid-feedback">Name is required (min 3 characters).</div></div>
      <div class="col-md-4"><label class="form-label">Category *</label><select class="form-select" name="category">${CATS.map(c=>`<option${p?.category===c?' selected':''}>${c}</option>`).join('')}</select></div>
      <div class="col-md-4"><label class="form-label">Price ₹ *</label><input type="number" class="form-control" name="price" min="0.01" step="0.01" value="${p?p.price:''}" placeholder="0.00" required><div class="invalid-feedback">Price must be greater than 0.</div></div>
      <div class="col-md-4"><label class="form-label">Stock *</label><input type="number" class="form-control" name="stock" min="0" step="1" value="${p?p.stock:''}" placeholder="0" required><div class="invalid-feedback">Stock cannot be negative.</div></div>
      <div class="col-md-4"><label class="form-label">GST rate *</label><select class="form-select" name="gst">${[0,5,12,18,28].map(g=>`<option value="${g}"${(p?p.gstPct:DB.settings.defaultGst)===g?' selected':''}>${g}%</option>`).join('')}</select></div>
      <div class="col-md-4"><label class="form-label">HSN code</label><input class="form-control mono" name="hsn" maxlength="8" value="${esc(p?.hsn||'')}" placeholder="8443"><div class="invalid-feedback">4–8 digits.</div></div>
      <div class="col-md-4"><label class="form-label">Unit</label><select class="form-select" name="unit">${['pcs','box','pack','set'].map(u=>`<option${p?.unit===u?' selected':''}>${u}</option>`).join('')}</select></div>
      <div class="col-md-4"><label class="form-label">Reorder point</label><input type="number" class="form-control" name="reorder" min="0" step="1" value="${p?p.reorder:5}"></div>
      <div class="col-12"><label class="form-label">Description</label><textarea class="form-control" name="desc" placeholder="Shown on catalog & invoice line context…">${esc(p?.desc||'')}</textarea></div>
    </div></form>`,
    footer:`<button class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button><button class="btn btn-grad" id="prodSave"><i class="bi bi-check2 me-1"></i>${p?'Update product':'Add product'}</button>`,
    onMount(signal){
      const f=$('#prodForm'),g=n=>f.elements[n];
      const save=()=>{
        let ok=true;const mark=(el,bad)=>{el.classList.toggle('is-invalid',bad);if(bad)ok=false;};
        mark(g('name'),g('name').value.trim().length<3);
        mark(g('price'),!(parseFloat(g('price').value)>0));
        mark(g('stock'),!(parseInt(g('stock').value)>=0));
        mark(g('hsn'),g('hsn').value&&!/^\d{4,8}$/.test(g('hsn').value.trim()));
        if(!ok){toast('error','Check the highlighted fields');return;}
        const data={name:g('name').value.trim(),category:g('category').value,price:parseFloat(g('price').value),stock:parseInt(g('stock').value),gstPct:+g('gst').value,hsn:g('hsn').value.trim(),unit:g('unit').value,reorder:Math.max(0,parseInt(g('reorder').value)||0),desc:g('desc').value.trim()};
        let saved;
        if(p){Object.assign(p,data);saved=p;}
        else{saved={id:'p'+uid()+Date.now()%1e4,...data,sku:'SKU-'+data.category.replace(/[^A-Z]/g,'').slice(0,2).toUpperCase()+'-'+pad(DB.products.length+1,3)};DB.products.push(saved);}
        persist();closeModal();toast('success',p?'Product updated':'Product added',esc(saved.name));
        onSaved?onSaved(saved):rerender();
      };
      $('#prodSave').addEventListener('click',save,{signal});
      f.addEventListener('submit',e=>{e.preventDefault();save();},{signal});
    }});
}

/* ---------- customers ---------- */
const uiCust={q:'',sort:'name',dir:1,page:1,sel:new Set()};
function filteredCustomers(){
  let list=[...DB.customers];const q=uiCust.q.trim().toLowerCase();
  if(q)list=list.filter(c=>(c.name+c.email+c.phone+c.city+c.contact).toLowerCase().includes(q));
  list.sort((a,b)=>{const r=uiCust.sort==='billed'?custBilled(a.id).t-custBilled(b.id).t:a.name.localeCompare(b.name);return r*uiCust.dir;});
  return list;
}
function vCustomers(){
  uiCust.sel=new Set();
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Customers</h2><div class="tiny dim">Registered by Admin &amp; Distributors — GSTIN-ready billing profiles.</div></div>
    <button class="btn btn-grad" data-action="cust-new"><i class="bi bi-person-plus me-2"></i>Add Customer</button>
  </div>
  <div class="glass rv">
    <div class="p-3 px-4 d-flex flex-wrap gap-2 align-items-center" style="border-bottom:1px solid var(--line)">
      <div class="position-relative" style="min-width:220px;flex:1;max-width:360px">
        <i class="bi bi-search position-absolute" style="left:12px;top:50%;transform:translateY(-50%);color:var(--dim);font-size:13px"></i>
        <input class="form-control ps-5" id="custQ" placeholder="Search name, email, phone, city…" value="${esc(uiCust.q)}">
      </div>
      <span class="mini-stat ms-auto"><i class="bi bi-people" style="color:var(--mag)"></i><b>${DB.customers.length}</b> registered</span>
    </div>
    <div id="custBulk"></div><div id="custTable"></div>
  </div>
  `,(signal)=>{
    renderCustTable();
    $('#custQ').addEventListener('input',debounce(e=>{uiCust.q=e.target.value;uiCust.page=1;renderCustTable();},160),{signal});
  });
}
function renderCustTable(){
  const box=$('#custTable');if(!box)return;
  const list=filteredCustomers(),size=8;
  uiCust.page=clamp(uiCust.page,1,Math.max(1,Math.ceil(list.length/size)));
  const rows=list.slice((uiCust.page-1)*size,uiCust.page*size);
  const allOn=rows.length&&rows.every(r=>uiCust.sel.has(r.id));
  box.innerHTML=rows.length?`<div class="table-scroll"><table class="tbl">
    <thead><tr><th style="width:36px"><input type="checkbox" class="form-check-input" id="chkAllCust" data-scope="cust" ${allOn?'checked':''} aria-label="Select page"></th>
    <th class="sortable" data-action="sort" data-scope="cust" data-key="name">Customer ${sortIcon(uiCust,'name')}</th><th>Phone</th><th>City</th><th>GSTIN</th>
    <th class="sortable text-end" data-action="sort" data-scope="cust" data-key="billed">Billed ${sortIcon(uiCust,'billed')}</th><th class="text-end">Actions</th></tr></thead>
    <tbody>${rows.map((c,ix)=>{const b=custBilled(c.id);return `<tr class="row-in" style="animation-delay:${ix*40}ms">
      <td><input type="checkbox" class="form-check-input" data-chk data-scope="cust" data-id="${c.id}" ${uiCust.sel.has(c.id)?'checked':''} aria-label="Select ${esc(c.name)}"></td>
      <td><div class="d-flex align-items-center gap-2"><span class="avatar sm a${(c.id.charCodeAt(1)%5)+1}">${esc(initials(c.name))}</span><div><div class="fw-bold">${esc(c.name)}</div><div class="tiny dim">${esc(c.email)}</div></div></div></td>
      <td class="mono small2 mut">+91 ${esc(c.phone)}</td>
      <td class="small2">${esc(c.city)}<div class="tiny dim">${esc(c.state)}</div></td>
      <td class="mono tiny mut">${esc(c.gstin||'—')}</td>
      <td class="text-end"><span class="num fw-bold">${money(b.t)}</span><div class="tiny dim">${b.n} invoice${b.n!==1?'s':''}</div></td>
      <td class="text-end"><button class="btn btn-ghost btn-xs" data-action="cust-edit" data-id="${c.id}" title="Edit"><i class="bi bi-pencil"></i></button> <button class="btn btn-danger-soft btn-xs" data-action="cust-del" data-id="${c.id}" title="Delete"><i class="bi bi-trash3"></i></button></td>
    </tr>`;}).join('')}</tbody></table></div>${pagerHTML(list.length,uiCust.page,size,'cust')}`
  :emptyHTML('bi-people','No customers match',`<button class="btn btn-grad btn-sm mt-2" data-action="cust-new"><i class="bi bi-person-plus me-1"></i>Register a customer</button>`);
  const bulk=$('#custBulk'),n=uiCust.sel.size;
  bulk.innerHTML=n?`<div class="bulkbar"><span class="small2 fw-bold">${n} selected</span><button class="btn btn-danger-soft btn-xs" data-action="bulk-del" data-scope="cust"><i class="bi bi-trash3 me-1"></i>Delete</button><button class="btn btn-ghost btn-xs ms-auto" data-action="bulk-clear" data-scope="cust">Clear</button></div>`:'';
}
function customerModal(id,onSaved){
  const c=id?custById(id):null;
  openModal({title:c?'Edit customer':'Register customer',lg:true,
    body:`<form id="custForm" novalidate><div class="row g-3">
      <div class="col-md-6"><label class="form-label">Business / customer name *</label><input class="form-control" name="name" value="${esc(c?.name||'')}" placeholder="Sharma General Store" required><div class="invalid-feedback">Name is required.</div></div>
      <div class="col-md-6"><label class="form-label">Contact person</label><input class="form-control" name="contact" value="${esc(c?.contact||'')}" placeholder="Rohit Sharma"></div>
      <div class="col-md-6"><label class="form-label">Email *</label><input class="form-control" name="email" value="${esc(c?.email||'')}" placeholder="name@business.in" required><div class="invalid-feedback">Enter a valid email address.</div></div>
      <div class="col-md-6"><label class="form-label">Phone *</label><div class="input-group"><span class="input-group-text">+91</span><input class="form-control" name="phone" maxlength="10" value="${esc(c?.phone||'')}" placeholder="10-digit mobile" required></div><div class="invalid-feedback d-block" data-phone-err hidden>Enter a 10-digit mobile number.</div></div>
      <div class="col-12"><label class="form-label">Address *</label><input class="form-control" name="address" value="${esc(c?.address||'')}" placeholder="Shop / street / area" required><div class="invalid-feedback">Address is required.</div></div>
      <div class="col-md-5"><label class="form-label">City *</label><input class="form-control" name="city" value="${esc(c?.city||'')}" required><div class="invalid-feedback">City is required.</div></div>
      <div class="col-md-4"><label class="form-label">State</label><select class="form-select" name="state">${STATES.map(s=>`<option${c?.state===s?' selected':''}>${s}</option>`).join('')}</select></div>
      <div class="col-md-3"><label class="form-label">Since</label><input type="date" class="form-control" name="joined" value="${c?.joined||isoToday()}" required></div>
      <div class="col-md-6"><label class="form-label">GSTIN <span class="dim">(optional)</span></label><input class="form-control mono" name="gstin" maxlength="15" style="text-transform:uppercase" value="${esc(c?.gstin||'')}" placeholder="23AABCA1234F1Z5"><div class="invalid-feedback">15-character GSTIN format.</div></div>
    </div></form>`,
    footer:`<button class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button><button class="btn btn-grad" id="custSave"><i class="bi bi-check2 me-1"></i>${c?'Update customer':'Register customer'}</button>`,
    onMount(signal){
      const f=$('#custForm'),g=n=>f.elements[n];
      g('gstin').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase(),{signal});
      g('phone').addEventListener('input',e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,10),{signal});
      const save=()=>{
        let ok=true;const mark=(el,bad)=>{el.classList.toggle('is-invalid',bad);if(bad)ok=false;};
        mark(g('name'),!g('name').value.trim());
        mark(g('email'),!emailOK(g('email').value.trim()));
        const pBad=!phoneOK(g('phone').value);mark(g('phone'),pBad);$('[data-phone-err]').hidden=!pBad;
        mark(g('address'),!g('address').value.trim());
        mark(g('city'),!g('city').value.trim());
        mark(g('gstin'),g('gstin').value.trim()&&!gstinOK(g('gstin').value.trim()));
        if(!ok){toast('error','Check the highlighted fields');return;}
        const data={name:g('name').value.trim(),contact:g('contact').value.trim(),email:g('email').value.trim(),phone:g('phone').value,address:g('address').value.trim(),city:g('city').value.trim(),state:g('state').value,joined:g('joined').value||isoToday(),gstin:g('gstin').value.trim()};
        let saved;
        if(c){Object.assign(c,data);saved=c;DB.invoices.forEach(i=>{if(i.customerId===c.id){i.customerName=c.name;i.qr=qrPayload(i);}});}
        else{saved={id:'c'+uid()+Date.now()%1e4,...data};DB.customers.push(saved);}
        persist();closeModal();toast('success',c?'Customer updated':'Customer registered',esc(saved.name));
        onSaved?onSaved(saved):rerender();
      };
      $('#custSave').addEventListener('click',save,{signal});
      f.addEventListener('submit',e=>{e.preventDefault();save();},{signal});
    }});
}
