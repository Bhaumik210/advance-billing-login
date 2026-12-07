/* ========================= assets/js/views/profile.js ======================
   Account profile, invoice branding and workspace controls.
=========================================================================== */
'use strict';

function vProfile(){
  const m=me(),s=DB.settings;
  const lsSize=storageOK?Math.round((localStorage.getItem(LS)||'').length/1024):0;
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Profile &amp; Settings</h2><div class="tiny dim">Your account, invoice branding and workspace controls.</div></div>
  </div>
  <div class="row g-3">
    <div class="col-lg-4">
      <div class="glass card-pad text-center mb-3 rv">
        <span class="avatar lg mx-auto mb-3">${esc(initials(m.name))}</span>
        <h3 class="disp fw-bold mb-1" style="font-size:19px">${esc(m.name)}</h3>
        <span class="role-chip role-${m.role}">${m.role}</span>
        <div class="text-start mt-3">
          ${[['bi-envelope',m.email],['bi-phone','+91 '+m.phone],['bi-building',m.company||'—'],['bi-geo-alt',m.address||'—'],['bi-calendar-check','Member since '+fmtD(m.joined)]].map(([ic,v])=>`<div class="d-flex gap-2 align-items-start py-2 small2" style="border-bottom:1px dashed rgba(168,139,250,.12)"><i class="bi ${ic}" style="color:var(--vio3);width:18px"></i><span class="mut text-break">${esc(v)}</span></div>`).join('')}
        </div>
        <div class="d-flex gap-2 mt-3">
          <div class="glass flex-fill p-2"><div class="num fw-bold" style="font-size:18px">${DB.invoices.filter(i=>i.createdBy===m.email).length}</div><div class="tiny dim">invoices by you</div></div>
          <div class="glass flex-fill p-2"><div class="num fw-bold" style="font-size:18px">${DB.customers.length}</div><div class="tiny dim">customers</div></div>
        </div>
      </div>
      <div class="glass card-pad rv">
        <h3 class="card-title mb-3"><i class="bi bi-hdd-stack"></i>Workspace</h3>
        <div class="d-flex align-items-center gap-2 mb-2"><span class="pulse-dot amber"></span><span class="small2 fw-bold">Frontend preview · local data</span></div>
        <div class="tiny dim mb-3">This UI mirrors your Django + SQLite backend. Point the store module at your REST endpoints to go live.</div>
        <div class="tiny mono mut mb-3">${DB.invoices.length} invoices · ${DB.products.length} products · ${DB.customers.length} customers · ${lsSize} KB stored</div>
        <div class="d-grid gap-2">
          <button class="btn btn-ghost btn-sm" data-action="export-json"><i class="bi bi-filetype-json me-1"></i>Export workspace JSON</button>
          <button class="btn btn-danger-soft btn-sm" data-action="reset-data"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset demo data</button>
        </div>
      </div>
    </div>
    <div class="col-lg-8">
      <div class="glass card-pad mb-3 rv">
        <h3 class="card-title mb-3"><i class="bi bi-person-gear"></i>Edit profile</h3>
        <form id="profForm" novalidate><div class="row g-3">
          <div class="col-md-6"><label class="form-label">Full name *</label><input class="form-control" name="name" value="${esc(m.name)}"><div class="invalid-feedback">Min 2 characters.</div></div>
          <div class="col-md-6"><label class="form-label">Email *</label><input class="form-control" name="email" value="${esc(m.email)}"><div class="invalid-feedback">Valid, unique email required.</div></div>
          <div class="col-md-6"><label class="form-label">Phone *</label><div class="input-group"><span class="input-group-text">+91</span><input class="form-control" name="phone" maxlength="10" value="${esc(m.phone)}"></div><div class="invalid-feedback d-block" data-pp hidden>10-digit mobile required.</div></div>
          <div class="col-md-6"><label class="form-label">Company</label><input class="form-control" name="company" value="${esc(m.company||'')}"></div>
          <div class="col-12"><label class="form-label">Address</label><input class="form-control" name="address" value="${esc(m.address||'')}"></div>
          <div class="col-12"><button class="btn btn-grad px-4" type="submit"><i class="bi bi-check2 me-1"></i>Save profile</button></div>
        </div></form>
      </div>
      <div class="glass card-pad rv">
        <h3 class="card-title mb-1"><i class="bi bi-building-gear"></i>Business &amp; invoice branding</h3>
        <div class="tiny dim mb-3">Applied live to invoice previews, QR payloads and PDF exports.</div>
        <form id="bizForm" novalidate><div class="row g-3">
          <div class="col-md-6"><label class="form-label">Business name *</label><input class="form-control" name="biz" value="${esc(s.biz)}"><div class="invalid-feedback">Required.</div></div>
          <div class="col-md-6"><label class="form-label">GSTIN</label><input class="form-control mono" name="gstin" maxlength="15" style="text-transform:uppercase" value="${esc(s.gstin)}"><div class="invalid-feedback">15-character GSTIN format.</div></div>
          <div class="col-12"><label class="form-label">Address on invoice</label><input class="form-control" name="address" value="${esc(s.address)}"></div>
          <div class="col-md-6"><label class="form-label">Billing email</label><input class="form-control" name="email" value="${esc(s.email)}"><div class="invalid-feedback">Valid email required.</div></div>
          <div class="col-md-6"><label class="form-label">Phone</label><input class="form-control" name="phone" value="${esc(s.phone)}"></div>
          <div class="col-md-4"><label class="form-label">Invoice prefix</label><input class="form-control mono" name="prefix" maxlength="6" style="text-transform:uppercase" value="${esc(s.prefix)}"><div class="invalid-feedback">2–6 letters/digits.</div><div class="tiny dim mt-1">Next: <span class="mono">${esc(peekId())}</span></div></div>
          <div class="col-md-4"><label class="form-label">Default GST for new products</label><select class="form-select" name="defaultGst">${[0,5,12,18,28].map(g=>`<option value="${g}"${s.defaultGst===g?' selected':''}>${g}%</option>`).join('')}</select></div>
          <div class="col-md-4"><label class="form-label d-block">Round off totals</label><div class="form-check form-switch mt-2"><input class="form-check-input" type="checkbox" role="switch" name="roundOff" id="roSwitch" ${s.roundOff?'checked':''}><label class="form-check-label small2 mut" for="roSwitch">Round grand total to ₹1</label></div></div>
          <div class="col-12"><label class="form-label">Terms &amp; conditions on invoice</label><textarea class="form-control" name="terms">${esc(s.terms)}</textarea></div>
          <div class="col-12"><button class="btn btn-grad px-4" type="submit"><i class="bi bi-check2 me-1"></i>Save branding</button></div>
        </div></form>
      </div>
    </div>
  </div>
  `,(signal)=>{
    $('#profForm').addEventListener('submit',e=>{
      e.preventDefault();const f=e.target,g=n=>f.elements[n];let ok=true;
      const mark=(el,bad)=>{el.classList.toggle('is-invalid',bad);if(bad)ok=false;};
      mark(g('name'),g('name').value.trim().length<2);
      const newEmail=g('email').value.trim();
      mark(g('email'),!emailOK(newEmail)||(newEmail!==m.email&&DB.users.some(u=>u.email===newEmail)));
      const pBad=!phoneOK(g('phone').value);mark(g('phone'),pBad);$('[data-pp]').hidden=!pBad;
      if(!ok){toast('error','Check the highlighted fields');return;}
      if(newEmail!==m.email){DB.session.email=newEmail;DB.invoices.forEach(i=>{if(i.createdBy===m.email)i.createdBy=newEmail;});}
      Object.assign(m,{name:g('name').value.trim(),email:newEmail,phone:g('phone').value,company:g('company').value.trim(),address:g('address').value.trim()});
      persist();toast('success','Profile saved','Your details are updated everywhere.');rerender();
    },{signal});
    $('#bizForm').addEventListener('submit',e=>{
      e.preventDefault();const f=e.target,g=n=>f.elements[n];let ok=true;
      const mark=(el,bad)=>{el.classList.toggle('is-invalid',bad);if(bad)ok=false;};
      mark(g('biz'),!g('biz').value.trim());
      mark(g('gstin'),g('gstin').value.trim()&&!gstinOK(g('gstin').value.trim().toUpperCase()));
      mark(g('email'),!emailOK(g('email').value.trim()));
      mark(g('prefix'),!/^[A-Z0-9]{2,6}$/.test(g('prefix').value.trim().toUpperCase()));
      if(!ok){toast('error','Check the highlighted fields');return;}
      Object.assign(DB.settings,{biz:g('biz').value.trim(),gstin:g('gstin').value.trim().toUpperCase(),address:g('address').value.trim(),email:g('email').value.trim(),phone:g('phone').value.trim(),prefix:g('prefix').value.trim().toUpperCase(),defaultGst:+g('defaultGst').value,roundOff:g('roundOff').checked,terms:g('terms').value.trim()});
      persist();toast('success','Invoice branding updated','New previews & PDFs use these details.');rerender();
    },{signal});
    ['gstin','prefix'].forEach(n=>$('#bizForm').elements[n].addEventListener('input',e=>e.target.value=e.target.value.toUpperCase(),{signal}));
    $('#profForm').elements.phone.addEventListener('input',e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,10),{signal});
  });
}
