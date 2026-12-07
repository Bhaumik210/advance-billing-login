/* ========================= assets/js/views/reports.js ======================
   Date-range reports: validated filter, KPIs, collections chart,
   paginated table and a branded PDF sheet.
=========================================================================== */
'use strict';

const uiRep={from:'',to:'',page:1,data:null};

function vReports(){
  const today=new Date();
  if(!uiRep.from){uiRep.from=iso(new Date(today.getFullYear(),today.getMonth(),1));uiRep.to=isoToday();}
  mount(`
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3 rv">
    <div class="flex-grow-1"><h2 class="disp fw-bold mb-0" style="font-size:22px">Reports</h2><div class="tiny dim">Filter by date range, see collections, export a branded PDF.</div></div>
    <span class="mini-stat"><i class="bi bi-shield-lock" style="color:var(--vio3)"></i>Admin section</span>
  </div>
  <div class="glass card-pad mb-3 rv">
    <form id="repForm" novalidate><div class="row g-3 align-items-end">
      <div class="col-6 col-md-3"><label class="form-label" for="repFrom">From *</label><input type="date" class="form-control" id="repFrom" value="${uiRep.from}"><div class="invalid-feedback d-block" id="fromErr" hidden>Required.</div></div>
      <div class="col-6 col-md-3"><label class="form-label" for="repTo">To *</label><input type="date" class="form-control" id="repTo" value="${uiRep.to}"><div class="invalid-feedback d-block" id="toErr" hidden>Required.</div></div>
      <div class="col-md-6 d-flex flex-wrap gap-2">
        <button type="button" class="chip" data-action="range-preset" data-preset="month">This month</button>
        <button type="button" class="chip" data-action="range-preset" data-preset="last">Last month</button>
        <button type="button" class="chip" data-action="range-preset" data-preset="30">Last 30 days</button>
        <button type="button" class="chip" data-action="range-preset" data-preset="all">All time</button>
      </div>
      <div class="col-12 d-flex flex-wrap gap-2 align-items-center">
        <button type="submit" class="btn btn-grad px-4"><i class="bi bi-funnel me-2"></i>Generate report</button>
        <button type="button" class="btn btn-ghost" id="repPdfBtn" data-action="report-pdf"><i class="bi bi-file-earmark-pdf me-2"></i>Download PDF report</button>
        <span class="tiny dim ms-auto" id="repNote"></span>
      </div>
    </div></form>
  </div>
  <div id="repResults"></div>
  `,(signal)=>{
    $('#repForm').addEventListener('submit',e=>{e.preventDefault();genReport();},{signal});
    genReport(true);
  });
}

function genReport(silent){
  const from=$('#repFrom').value,to=$('#repTo').value,f=$('#repFrom'),t=$('#repTo');
  f.classList.remove('is-invalid');t.classList.remove('is-invalid');$('#fromErr').hidden=true;$('#toErr').hidden=true;
  let bad=false;
  if(!from){f.classList.add('is-invalid');$('#fromErr').hidden=false;bad=true;}
  if(!to){t.classList.add('is-invalid');$('#toErr').textContent='Required.';$('#toErr').hidden=false;bad=true;}
  if(from&&to&&from>to){t.classList.add('is-invalid');$('#toErr').textContent='“To” must be on or after “From”.';$('#toErr').hidden=false;bad=true;}
  if(bad){toast('error','Invalid date range','Fix the highlighted dates and generate again.');return;}
  uiRep.from=from;uiRep.to=to;uiRep.page=1;
  const list=DB.invoices.filter(i=>i.date>=from&&i.date<=to).sort((a,b)=>a.date.localeCompare(b.date));
  const billed=list.reduce((a,b)=>a+b.total,0);
  const paid=list.filter(i=>i.status==='paid'),collected=paid.reduce((a,b)=>a+b.total,0);
  uiRep.data={from,to,list,billed,collected,outstanding:billed-collected,count:list.length,avg:list.length?billed/list.length:0};
  renderReport();
  if(!silent)toast('success','Report generated',`${list.length} invoices · ${fmtD(from)} → ${fmtD(to)}`);
}

function repBuckets(){
  const d=uiRep.data,days=Math.round((parseISO(d.to)-parseISO(d.from))/864e5)+1;
  const mode=days<=31?'day':days<=120?'week':'month',map=new Map();
  const keyOf=ds=>{const dt=parseISO(ds);if(mode==='day')return ds;if(mode==='week'){const wd=new Date(dt);wd.setDate(dt.getDate()-((dt.getDay()+6)%7));return iso(wd);}return ds.slice(0,7);};
  for(let i=0;i<days;i++){const k=keyOf(isoAdd(parseISO(d.from),i));if(!map.has(k))map.set(k,{col:0,out:0});}
  d.list.forEach(i=>{const k=keyOf(i.date);if(!map.has(k))map.set(k,{col:0,out:0});const b=map.get(k);if(i.status==='paid')b.col+=i.total;else b.out+=i.total;});
  const keys=[...map.keys()].sort();
  const lab=k=>mode==='month'?parseISO(k+'-01').toLocaleDateString('en-GB',{month:'short',year:'2-digit'}):parseISO(k).toLocaleDateString('en-GB',{day:'2-digit',month:'short'});
  return {labels:keys.map(lab),col:keys.map(k=>map.get(k).col),out:keys.map(k=>map.get(k).out),mode};
}

/* full render — happens once per generated report */
function renderReport(){
  const d=uiRep.data;if(!d)return;
  const box=$('#repResults');if(!box)return;
  const paidN=d.list.filter(i=>i.status==='paid').length,overN=d.list.filter(isOverdue).length,pendN=d.list.length-paidN-overN;
  $('#repNote').textContent=`Figures include invoices dated ${fmtD(d.from)} → ${fmtD(d.to)}.`;
  box.innerHTML=`
  <div class="row g-3 mb-3">
    ${[
      ['Invoices in range',d.count,0,'bi-receipt-cutoff','it-vio'],
      ['Total billed',d.billed,1,'bi-cash-stack','it-blu'],
      ['Amount collected',d.collected,1,'bi-patch-check','it-grn'],
      ['Outstanding',d.outstanding,1,'bi-hourglass-split','it-amb']
    ].map(([l,v,m,ic,ti])=>`<div class="col-6 col-xl-3 rv in"><div class="glass hoverable kpi"><div class="d-flex align-items-center gap-2"><span class="icon-tile ${ti}"><i class="bi ${ic}"></i></span><span class="kpi-lab">${l}</span></div><div class="kpi-val num" data-rcount="${v}" data-money="${m}">0</div><div class="tiny dim">${l==='Invoices in range'?`avg ${money(d.avg)}`:l==='Amount collected'?`${paidN} paid invoices`:l==='Outstanding'?`${pendN} pending · ${overN} overdue`:'incl. GST & discounts'}</div></div></div>`).join('')}
  </div>
  <div class="row g-3 mb-3">
    <div class="col-lg-8 rv in"><div class="glass card-pad">
      <h3 class="card-title mb-2"><i class="bi bi-bar-chart-line"></i>Collections timeline</h3>
      <div class="d-flex gap-3 tiny mut mb-2"><span><span class="legend-dot" style="background:#8b5cf6"></span> Collected (paid)</span><span><span class="legend-dot" style="background:#38bdf8"></span> Outstanding</span></div>
      <div class="chart-box" style="height:250px"><canvas id="repChart"></canvas></div>
    </div></div>
    <div class="col-lg-4 rv in"><div class="glass card-pad h-100">
      <h3 class="card-title mb-3"><i class="bi bi-pie-chart"></i>Status split</h3>
      ${[['Paid',paidN,'#34d399'],['Pending',pendN,'#fbbf24'],['Overdue',overN,'#fb7185']].map(([l,n,c])=>`<div class="bar-row"><div class="d-flex justify-content-between small2"><span><span class="legend-dot me-1" style="background:${c}"></span>${l}</span><span class="num mut">${n} inv</span></div><div class="bar-track"><i style="width:${d.count?n/d.count*100:0}%;background:${c}"></i></div></div>`).join('')}
      <div class="alert2 al-info tiny mt-3"><i class="bi bi-file-earmark-pdf"></i><span>The PDF export carries your logo, this range, KPIs and the full invoice table.</span></div>
    </div></div>
  </div>
  <div class="glass rv in">
    <div class="p-3 px-4" style="border-bottom:1px solid var(--line)"><h3 class="card-title"><i class="bi bi-table"></i>Invoices in range</h3></div>
    <div id="repTable"></div>
  </div>`;
  $$('#repResults [data-rcount]').forEach(el=>countUp(el,+el.dataset.rcount,el.dataset.money==='1'?(v=>money(v)):(v=>Math.round(v).toLocaleString('en-IN'))));
  renderReportTable();
  const cv=$('#repChart');
  if(cv&&window.Chart){
    const b=repBuckets();
    chartOn(cv,{type:'bar',data:{labels:b.labels,datasets:[
      {label:'Collected',data:b.col,backgroundColor:'#8b5cf6',borderRadius:5,maxBarThickness:26},
      {label:'Outstanding',data:b.out,backgroundColor:'#38bdf8',borderRadius:5,maxBarThickness:26}
    ]},options:{maintainAspectRatio:false,animation:{duration:reducedMotion()?0:600},
      scales:{x:{grid:{display:false},ticks:{maxTicksLimit:10,font:{size:10}}},y:{ticks:{callback:v=>'₹'+(v>=100000?(v/100000).toFixed(1)+'L':v>=1000?(v/1000).toFixed(0)+'k':v),font:{size:10}},grid:{color:'rgba(168,139,250,.08)'}}},
      plugins:{legend:{display:false},tooltip:{backgroundColor:'#17142a',borderColor:'rgba(168,139,250,.3)',borderWidth:1,padding:10,callbacks:{label:c=>' '+c.dataset.label+': '+money(c.parsed.y)}}}}});
  }else if(cv){cv.parentElement.innerHTML='<div class="empty py-4 small2"><i class="bi bi-bar-chart"></i>Chart library offline — figures remain in the cards.</div>';}
}

/* table-only render — used by pagination so the chart is never rebuilt */
function renderReportTable(){
  const d=uiRep.data,box=$('#repTable');if(!d||!box)return;
  const size=10;
  uiRep.page=clamp(uiRep.page,1,Math.max(1,Math.ceil(d.list.length/size)));
  const rows=d.list.slice((uiRep.page-1)*size,uiRep.page*size);
  box.innerHTML=rows.length?`<div class="table-scroll"><table class="tbl"><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th class="text-end">Total</th></tr></thead>
    <tbody>${rows.map(i=>`<tr class="clickable" data-action="drawer-inv" data-id="${esc(i.id)}"><td class="mono tiny">${esc(i.id)}</td><td>${esc(i.customerName)}</td><td class="small2 mut">${fmtD(i.date)}</td><td>${stBadge(i)}</td><td class="text-end num fw-bold">${money(i.total)}</td></tr>`).join('')}</tbody></table></div>${pagerHTML(d.list.length,uiRep.page,size,'rep')}`
  :emptyHTML('bi-calendar-x','No invoices in this range','Try a wider range or another preset.');
}

function reportSheetHTML(){
  const d=uiRep.data,s=DB.settings;
  return `<div class="inv-doc">
  <div class="inv-head">
    <div class="d-flex gap-3 align-items-start">${logoSVG(54)}<div><div class="inv-biz-name">${esc(s.biz)}</div><div class="inv-biz-sub">${esc(s.address)}<br><span class="mono">GSTIN ${esc(s.gstin)}</span></div></div></div>
    <div><div class="inv-title" style="font-size:19px">COLLECTIONS REPORT</div><div class="inv-meta">Range <b>${fmtD(d.from)} → ${fmtD(d.to)}</b><br>Generated <b>${fmtD(isoToday())}</b></div></div>
  </div>
  <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:18px 0 6px"><tr>
    ${[['Invoices',d.count,'#f3f0ff','#6d28d9'],['Billed',money(d.billed),'#eef6ff','#0369a1'],['Collected',money(d.collected),'#ecfdf5','#047857'],['Outstanding',money(d.outstanding),'#fffbeb','#b45309']].map(([l,v,bg,fg])=>`<td style="background:${bg};border-radius:10px;padding:12px 14px;width:25%"><div style="font-family:'JetBrains Mono';font-size:8.5px;letter-spacing:.14em;color:#8a86a3;text-transform:uppercase">${l}</div><div class="disp" style="font-size:17px;font-weight:700;color:${fg}">${v}</div></td>`).join('')}
  </tr></table>
  <table class="inv-table"><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th><th>Status</th><th class="r">Items</th><th class="r">Total</th></tr></thead>
  <tbody>${d.list.map(i=>`<tr style="page-break-inside:avoid"><td class="mono">${esc(i.id)}</td><td>${esc(i.customerName)}</td><td>${fmtD(i.date)}</td><td>${fmtD(i.due)}</td><td><b style="color:${i.status==='paid'?'#047857':isOverdue(i)?'#be123c':'#b45309'}">${statusOf(i).toUpperCase()}</b></td><td class="r">${i.items.length}</td><td class="r"><b>${inr2.format(i.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">No invoices in the selected range.</td></tr>'}
  <tr><td colspan="6" class="r"><b>Total billed</b></td><td class="r"><b>${inr2.format(d.billed)}</b></td></tr>
  <tr><td colspan="6" class="r"><b>Amount collected</b></td><td class="r" style="color:#047857"><b>${inr2.format(d.collected)}</b></td></tr>
  </tbody></table>
  <div class="inv-brandbar"><span>Generated by <b>Advance Billing System with QR</b></span><span class="mono">${fmtD(d.from)} → ${fmtD(d.to)}</span></div>
</div>`;
}
