/* ========================= assets/js/views/scanner.js ======================
   Scan & Verify — upload / drag-drop / paste / camera decode, payload
   parsing, database match, error states and a scan log.
=========================================================================== */
'use strict';

function vScan(){
  const recent=[...DB.invoices].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Scan &amp; Verify</h2><div class="tiny dim">Upload, paste or capture an invoice QR — decoded locally, matched against your database.</div></div>
  </div>
  <div class="row g-3">
    <div class="col-lg-7 rv">
      <div class="glass card-pad">
        <div id="dzWrap">
          <div class="dropzone" id="dz" tabindex="0" role="button" aria-label="Upload QR image">
            <i class="bi bi-qr-code-scan dz-ico"></i>
            <div class="disp fw-bold mt-2" style="font-size:17px">Drop the QR image here</div>
            <div class="small2 mut mt-1">or <span class="grad-text fw-bold">browse files</span> · paste from clipboard works too</div>
            <div class="tiny dim mt-2 mono">PNG · JPG · WEBP — decoded on-device, nothing uploaded</div>
            <img id="upPreview" alt="" hidden style="max-height:150px;border-radius:12px;margin-top:14px;border:1px solid var(--line2)">
            <div class="tiny mono mt-2" id="upName" style="color:var(--vio3)"></div>
          </div>
          <input type="file" id="qrFile" accept="image/*" hidden>
        </div>
        <div id="camWrap" hidden>
          <div class="scan-video-wrap"><video id="camVideo" autoplay muted playsinline></video><div class="scan-frame"></div></div>
          <div class="d-flex align-items-center gap-2 mt-2"><span class="pulse-dot"></span><span class="small2 mut">Scanning live camera… hold the QR inside the frame</span></div>
        </div>
        <div class="d-flex flex-wrap gap-2 mt-3">
          <button class="btn btn-ghost btn-sm" data-action="scan-browse"><i class="bi bi-upload me-1"></i>Browse image</button>
          <button class="btn btn-ghost btn-sm" id="camBtn" data-action="scan-cam"><i class="bi bi-camera-video me-1"></i>Use camera</button>
          <button class="btn btn-ghost btn-sm ms-auto" data-action="scan-clear"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset</button>
        </div>
      </div>
      <div id="scanResult" class="mt-3"></div>
    </div>
    <div class="col-lg-5">
      <div class="glass card-pad mb-3 rv">
        <h3 class="card-title mb-3"><i class="bi bi-magic"></i>No QR handy? Generate a test one</h3>
        <div class="small2 mut mb-2">Pick a saved invoice — we render its QR and run it through the same decoder pipeline:</div>
        <div class="d-flex flex-wrap gap-2">${recent.map(i=>`<button class="chip" data-action="scan-sample" data-id="${esc(i.id)}"><i class="bi bi-qr-code tiny"></i><span class="mono tiny">${esc(i.id)}</span> · ${money(i.total)}</button>`).join('')}</div>
        <a id="sampleDl" class="btn btn-ghost btn-xs mt-3" hidden download="sample-qr.png"><i class="bi bi-download me-1"></i>Save sample QR PNG</a>
      </div>
      <div class="glass card-pad mb-3 rv">
        <h3 class="card-title mb-3"><i class="bi bi-signpost-split"></i>How verification works</h3>
        ${['Upload or capture the QR printed on any Advance invoice.','We decode ID, customer, item count, date & total locally.','The record is matched against your database and rendered here.'].map((s,i)=>`<div class="d-flex gap-2 mb-3 align-items-start"><span class="step-num">${i+1}</span><span class="small2 mut">${s}</span></div>`).join('')}
        <div class="alert2 al-warn tiny"><i class="bi bi-shield-exclamation"></i><span>Invalid, empty or foreign QR codes are rejected with a clear error — nothing is written to your books.</span></div>
      </div>
      <div class="glass card-pad rv">
        <h3 class="card-title mb-2"><i class="bi bi-clock-history"></i>Recent scans</h3>
        <div id="scanLog" class="d-flex flex-wrap gap-2"></div>
      </div>
    </div>
  </div>
  `,(signal)=>{
    renderScanLog();
    const dz=$('#dz'),file=$('#qrFile');
    dz.addEventListener('click',()=>file.click(),{signal});
    dz.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click();}},{signal});
    ['dragover','dragenter'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('over');},{signal}));
    ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('over');},{signal}));
    dz.addEventListener('drop',e=>{const f=e.dataTransfer.files?.[0];if(f)handleQRFile(f);},{signal});
    file.addEventListener('change',()=>{const f=file.files?.[0];if(f)handleQRFile(f);file.value='';},{signal});
    document.addEventListener('paste',e=>{const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item){const f=item.getAsFile();if(f)handleQRFile(f);}},{signal});
  });
}

function renderScanLog(){
  const box=$('#scanLog');if(!box)return;
  box.innerHTML=DB.scans.slice(0,8).map(s=>`<span class="chip" style="cursor:default"><i class="bi ${s.ok?'bi-check-circle':'bi-x-circle'} tiny" style="color:${s.ok?'var(--grn)':'var(--ros)'}"></i><span class="tiny mono">${esc(s.label)}</span><span class="tiny dim">${new Date(s.t).toLocaleDateString('en-GB',{day:'2-digit',month:'short'})}</span></span>`).join('')||'<span class="tiny dim">No scans yet.</span>';
}
function handleQRFile(f){
  if(!f.type.startsWith('image/')){toast('error','Unsupported file','Upload a PNG, JPG or WEBP image of the QR.');showScanError('That file is not an image.');return;}
  if(!f.size){toast('error','Empty file','The uploaded image is empty.');showScanError('The uploaded image is empty.');return;}
  if(!window.jsQR){toast('error','Decoder unavailable','jsQR failed to load — check your connection.');return;}
  const rd=new FileReader();
  rd.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const scale=Math.min(1,1400/Math.max(img.width,img.height));
      const cv=document.createElement('canvas');cv.width=Math.round(img.width*scale);cv.height=Math.round(img.height*scale);
      const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);cx.drawImage(img,0,0,cv.width,cv.height);
      const pv=$('#upPreview');if(pv){pv.src=rd.result;pv.hidden=false;}
      const nm=$('#upName');if(nm)nm.textContent=f.name;
      const code=jsQR(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height);
      handleDecoded(code?.data);
    };
    img.onerror=()=>{toast('error','Could not read image');showScanError('The image could not be decoded.');};
    img.src=rd.result;
  };
  rd.readAsDataURL(f);
}
function logScan(ok,label){DB.scans.unshift({t:Date.now(),ok,label});DB.scans=DB.scans.slice(0,8);persist();renderScanLog();}
function showScanError(reason,detail=''){
  logScan(false,'Failed scan');
  const box=$('#scanResult');if(!box)return;
  box.innerHTML=`<div class="result-card rc-err"><div class="d-flex gap-2 align-items-center mb-2"><i class="bi bi-x-octagon-fill" style="color:var(--ros);font-size:20px"></i><span class="disp fw-bold">Verification failed</span></div>
  <div class="small2 mut">${esc(reason)}</div>${detail?`<div class="mono tiny mt-2 p-2 rounded-3" style="background:rgba(251,113,133,.08);word-break:break-all">${esc(detail)}</div>`:''}
  <div class="tiny dim mt-2">Tips: use a sharp, well-lit image with the full QR visible, or generate a test QR from the panel on the right.</div></div>`;
}
function handleDecoded(text){
  const box=$('#scanResult');if(!box)return;
  if(!text||!text.trim()){toast('error','No QR code found','The image contains no readable QR.');showScanError('No QR code was found in this image.');return;}
  text=text.trim();
  let data=null;
  try{const j=JSON.parse(text);if(j&&j.app==='ABS'&&j.id)data=j;}catch{}
  if(!data&&text.startsWith('ABS|')){const p=text.split('|');if(p.length>=6)data={app:'ABS',id:p[1],customer:p[2],items:+p[3],total:+p[4],date:p[5]};}
  if(!data){toast('error','Not an Advance invoice QR','The QR decoded, but it is not an Advance Billing payload.');showScanError('This QR is not an Advance Billing System invoice.',text.slice(0,180));return;}
  const inv=invById(data.id);
  if(!inv){
    logScan(false,data.id+' (not found)');
    toast('warning','QR decoded — no matching record',esc(data.id)+' is not in this workspace.');
    box.innerHTML=`<div class="result-card rc-warn"><div class="d-flex gap-2 align-items-center mb-2"><i class="bi bi-question-octagon-fill" style="color:var(--amb);font-size:20px"></i><span class="disp fw-bold">Valid QR, unknown invoice</span></div>
    <div class="small2 mut mb-2">The payload is a genuine Advance invoice, but <b class="mono">${esc(data.id)}</b> doesn't exist in this database.</div>
    <div class="row g-2">${[['Invoice',data.id],['Customer',data.customer],['Date',data.date],['Items',data.items],['Total',money(+data.total||0)]].map(([k,v])=>`<div class="col-6 col-md-4 kv"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`).join('')}</div></div>`;
    return;
  }
  logScan(true,inv.id);
  toast('success','Invoice verified',esc(inv.id)+' matched your database.');
  box.innerHTML=`<div class="result-card rc-ok">
    <div class="d-flex gap-2 align-items-center mb-3"><i class="bi bi-patch-check-fill" style="color:var(--grn);font-size:22px"></i><span class="disp fw-bold" style="font-size:17px">Invoice verified</span><span class="ms-auto">${stBadge(inv)}</span></div>
    <div class="row g-3 mb-3">
      ${[['Invoice ID',`<span class="mono">${esc(inv.id)}</span>`],['Customer',esc(inv.customerName)],['Date',fmtD(inv.date)],['Items',inv.items.length+' lines · '+inv.items.reduce((a,b)=>a+ +b.qty,0)+' units'],['Total',`<span class="num grad-text fw-bold" style="font-size:17px">${money(inv.total)}</span>`],['Due',fmtD(inv.due)]].map(([k,v])=>`<div class="col-6 col-md-4 kv"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}
    </div>
    <div class="d-flex flex-wrap gap-2">
      <button class="btn btn-grad btn-sm" data-action="goto" data-route="#/invoices/${esc(inv.id)}"><i class="bi bi-eye me-1"></i>Open full invoice</button>
      <button class="btn btn-ghost btn-sm" data-action="pdf-invoice" data-id="${esc(inv.id)}"><i class="bi bi-file-earmark-pdf me-1"></i>Download PDF</button>
      <button class="btn btn-ghost btn-sm" data-action="copy" data-copy="${esc(inv.qr)}"><i class="bi bi-clipboard me-1"></i>Copy payload</button>
    </div></div>`;
}
