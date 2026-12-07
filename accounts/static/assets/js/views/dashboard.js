/* ======================= assets/js/views/dashboard.js ======================
   Home / command centre: KPIs, revenue pulse, collections, recent bills,
   low-stock alerts and top products.
=========================================================================== */
'use strict';

function vDashboard(){
  mount('<div class="glass card-pad text-center"><div class="spinner-border spinner-border-sm me-2"></div>Loading dashboard...</div>');

  djangoRequest('/api/dashboard/data/')
    .then(({data})=>{
      if(!data?.ok||!data.summary)throw new Error(data?.message||'Dashboard data unavailable.');
      window.dashboardApiData=data;
      renderDjangoDashboard(data);
    })
    .catch(error=>{
      mount(`<div class="glass card-pad text-center">
        <i class="bi bi-exclamation-circle text-danger fs-3"></i>
        <h3 class="card-title mt-3">Dashboard could not load</h3>
        <p class="small2 mut">${esc(error.message||'Please sign in again and retry.')}</p>
        <button class="btn btn-grad" onclick="location.reload()">Retry</button>
      </div>`);
    });
}

function renderDjangoDashboard(data){
  const m=me(),today=new Date(),h=today.getHours();
  const greet=h<12?'Good morning':h<17?'Good afternoon':'Good evening';
  const summary=data.summary;
  const monthName=today.toLocaleDateString('en-GB',{month:'long'});
  const revNow=summary.monthly_sales||0;
  const delta=0;
  const collected=data.collections?.collected??summary.monthly_received??0;
  const pending=data.collections?.pending??summary.monthly_pending??0;
  const overdue=data.collections?.overdue||0;
  const paidM={length:0},pendM={length:0},overM={length:0};
  const todayInv={
    length:data.today_invoice_count||0,
    reduce:()=>summary.today_sales||0
  };
  const revSpark=(data.revenue_daily||[]).slice(-14).map(x=>x.total||0);
  const invSpark=[];
  const newCustM=0;
  const custSpark=[];
  const low=data.low_stock||[];
  const catCounts=(data.category_counts||[]).map(x=>x.count||0);
  const recent=(data.recent_invoices||[]).map(i=>({
    ...i,
    customerId:String(i.customer_id||'0'),
    customerName:String(i.customer_name||'Unknown customer'),
    items_count:Number(i.items_count||0),
    date:String(i.date||'')
  }));
  const top=(data.top_products||[]).map(t=>({
    p:{name:t.name,category:t.category},
    qty:Number(t.qty||0)
  }));
  const maxQty=Math.max(...top.map(t=>t.qty),1);
  const barHues=['#a855f7','#6366f1','#38bdf8','#e879f9','#fbbf24'];
  mount(`
  <div class="d-flex flex-wrap align-items-end gap-3 mb-4 rv">
    <div class="flex-grow-1">
      <div class="tiny mono dim mb-1">${today.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).toUpperCase()}</div>
      <h2 class="hero-h">${greet}, <span class="grad-text">${esc(m.name.split(' ')[0])}</span> <i class="bi ${h<17?'bi-brightness-high':'bi-moon-stars'}" style="font-size:.7em;color:var(--amb)"></i></h2>
      <div class="mut small2 mt-1">Your books at a glance — billed, collected and verified.</div>
    </div>
    <div class="d-flex flex-wrap gap-2">
      <span class="mini-stat"><i class="bi bi-receipt" style="color:var(--vio3)"></i>Today <b>${todayInv.length}</b> invoices · <b>${money(todayInv.reduce((a,b)=>a+b.total,0))}</b></span>
      <button class="btn btn-ghost" data-action="goto" data-route="#/scan"><i class="bi bi-qr-code-scan me-2"></i>Scan QR</button>
    </div>
  </div>

  <div class="row g-3 mb-3">
    ${[
      {lab:`Revenue · ${monthName}`,val:revNow,m:1,icon:'bi-cash-coin',tile:'it-vio',glow:'#a855f7',delta:`<span class="delta ${delta>=0?'up':'down'}"><i class="bi bi-arrow-${delta>=0?'up':'down'}-right"></i>${Math.abs(delta)}% vs last month</span>`,sp:spark(revSpark,'#a855f7')},
      {lab:'Invoices · all time',val:summary.total_invoices,m:0,icon:'bi-receipt-cutoff',tile:'it-blu',glow:'#38bdf8',delta:`<span class="delta up"><i class="bi bi-plus-lg"></i>${summary.active_invoice_count} active invoices</span>`,sp:spark(invSpark,'#38bdf8')},
      {lab:'Customers',val:summary.total_customers,m:0,icon:'bi-people',tile:'it-mag',glow:'#e879f9',delta:`<span class="delta up"><i class="bi bi-person-plus"></i>Live database records</span>`,sp:spark(custSpark,'#e879f9')},
      {lab:'Products live',val:summary.total_products,m:0,icon:'bi-box-seam',tile:'it-amb',glow:'#fbbf24',delta:low.length?`<button class="delta warn border-0" data-action="goto-low"><i class="bi bi-exclamation-triangle"></i>${low.length} low on stock</button>`:`<span class="delta up"><i class="bi bi-check2"></i>Stock healthy</span>`,sp:spark(catCounts,'#fbbf24')}
    ].map(k=>`<div class="col-6 col-xl-3 rv"><div class="glass hoverable kpi h-100"><span class="glow" style="background:${k.glow}"></span>
      <div class="d-flex align-items-center gap-2"><span class="icon-tile ${k.tile}"><i class="bi ${k.icon}"></i></span><span class="kpi-lab">${k.lab}</span></div>
      <div class="kpi-val num" data-count="${k.val}" data-money="${k.m}">0</div>${k.delta}${k.sp}</div></div>`).join('')}
  </div>

  <div class="row g-3 mb-3">
    <div class="col-lg-8 rv"><div class="glass card-pad h-100">
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h3 class="card-title"><i class="bi bi-activity"></i>Revenue pulse</h3>
        <div class="ms-auto d-flex gap-2" id="revRange">
          <button class="chip on" data-action="rev-range" data-range="7">7D</button>
          <button class="chip" data-action="rev-range" data-range="30">30D</button>
          <button class="chip" data-action="rev-range" data-range="365">12M</button>
        </div>
      </div>
      <div class="d-flex gap-3 tiny mut mb-2"><span><span class="legend-dot" style="background:#a78bfa"></span> Billed</span></div>
      <div class="chart-box"><canvas id="revChart" aria-label="Revenue chart"></canvas></div>
    </div></div>
    <div class="col-lg-4 rv"><div class="glass card-pad h-100">
      <h3 class="card-title mb-1"><i class="bi bi-pie-chart"></i>Collections · ${monthName}</h3>
      <div class="tiny dim mb-2">Where this month's billing stands</div>
      <div class="chart-box" style="height:190px"><canvas id="statusChart" aria-label="Collections chart"></canvas></div>
      <div class="mt-3">
        ${[['Collected',collected,'#34d399',paidM.length],['Pending',pending,'#fbbf24',pendM.length],['Overdue',overdue,'#fb7185',overM.length]].map(([l,v,c,n])=>`<div class="d-flex align-items-center gap-2 py-1 small2"><span class="legend-dot" style="background:${c}"></span><span class="mut">${l}</span><span class="ms-auto num fw-bold">${money(v)}</span></div>`).join('')}
      </div>
    </div></div>
  </div>

  <div class="row g-3 mb-3">
    <div class="col-lg-8 rv"><div class="glass h-100">
      <div class="d-flex align-items-center gap-2 p-3 px-4" style="border-bottom:1px solid var(--line)">
        <h3 class="card-title"><i class="bi bi-clock-history"></i>Recent invoices</h3>
        <button class="btn btn-ghost btn-xs ms-auto" data-action="goto" data-route="#/invoices">View all <i class="bi bi-arrow-right ms-1"></i></button>
      </div>
      <div class="table-scroll"><table class="tbl">
        <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th class="text-end">Total</th><th></th></tr></thead>
        <tbody>${recent.map(i=>`<tr>
          <td><span class="mono tiny">${esc(i.number)}</span><div class="tiny dim">${i.items_count} item${i.items_count>1?'s':''}</div></td>
          <td><div class="d-flex align-items-center gap-2"><span class="avatar sm a${(i.customerId.charCodeAt(1)%5)+1}">${esc(initials(i.customerName))}</span><span class="text-truncate" style="max-width:170px">${esc(i.customerName)}</span></div></td>
          <td class="small2 mut">${fmtD(i.date)}</td><td>${stBadge(i)}</td>
          <td class="text-end num fw-bold">${money(i.total)}</td>
          <td data-stop><button class="btn btn-ghost btn-xs" data-action="goto" data-route="#/invoices" aria-label="Open"><i class="bi bi-chevron-right"></i></button></td></tr>`).join('')}</tbody>
      </table></div>
    </div></div>
    <div class="col-lg-4">
      <div class="glass card-pad mb-3 rv">
        <div class="d-flex align-items-center gap-2 mb-3"><h3 class="card-title"><i class="bi bi-exclamation-triangle" style="color:var(--amb)"></i>Low stock alerts</h3><button class="btn btn-ghost btn-xs ms-auto" data-action="goto-low">All</button></div>
        ${low.length?low.slice(0,4).map(p=>`<div class="d-flex align-items-center gap-2 mb-3">
          ${catTile(p)}<div class="flex-grow-1"><div class="small2 fw-bold text-truncate">${esc(p.name)}</div>
          <div class="d-flex align-items-center gap-2"><div class="stockbar"><i style="width:${clamp(p.stock/Math.max(p.reorder*2,1)*100,4,100)}%;background:linear-gradient(90deg,#fb7185,#fbbf24)"></i></div><span class="tiny ${p.stock<=p.reorder/2?'text-danger':'mut'}">${p.stock} / ${p.reorder}</span></div></div>
          <button class="btn btn-soft btn-xs" data-action="restock" data-id="${p.id}" title="Add 25 units">+25</button></div>`).join(''):`<div class="small2 mut"><i class="bi bi-check2-circle me-1" style="color:var(--grn)"></i>Every product is above its reorder point.</div>`}
      </div>
      <div class="glass card-pad rv">
        <h3 class="card-title mb-3"><i class="bi bi-trophy"></i>Top products</h3>
        ${top.map((t,i)=>`<div class="bar-row"><div class="d-flex justify-content-between small2"><span class="text-truncate me-2">${esc(t.p.name)}</span><span class="num mut">${t.qty} u</span></div><div class="bar-track"><i style="width:${t.qty/maxQty*100}%;background:linear-gradient(90deg,${barHues[i]},${barHues[(i+1)%5]})"></i></div></div>`).join('')}
      </div>
    </div>
  </div>

  <div class="banner-qr rv">
    <i class="bi bi-qr-code big-ico"></i>
    <div class="row align-items-center g-3">
      <div class="col-md-8">
        <h3 class="disp fw-bold mb-1" style="font-size:19px">Verify any invoice in one scan</h3>
        <div class="small2 mut">Drop a QR image from a printed bill — we decode the ID, customer, items &amp; total locally and match it against your database.</div>
      </div>
      <div class="col-md-4 text-md-end"><button class="btn btn-grad px-4" data-action="goto" data-route="#/scan"><i class="bi bi-qr-code-scan me-2"></i>Open scanner</button></div>
    </div>
  </div>
  `,()=>{
    $$('#view [data-count]').forEach(el=>countUp(el,+el.dataset.count,el.dataset.money==='1'?(v=>money(v)):(v=>Math.round(v).toLocaleString('en-IN'))));
    if(!window.Chart){$$('.chart-box').forEach(b=>b.innerHTML='<div class="empty py-4 small2"><i class="bi bi-bar-chart"></i>Chart library offline — data remains in the tables.</div>');return;}
    Chart.defaults.color='#9d97b8';Chart.defaults.borderColor='rgba(168,139,250,.09)';Chart.defaults.font.family='Inter';
    buildRevChart(7);
    const sc=$('#statusChart');
    if(sc){
      const centerText={id:'ct',afterDraw(c){const{ctx,chartArea}=c;const x=(chartArea.left+chartArea.right)/2,y=(chartArea.top+chartArea.bottom)/2;ctx.save();ctx.textAlign='center';ctx.fillStyle='#f2f0ff';ctx.font="700 17px 'Space Grotesk'";ctx.fillText(money(collected),x,y-2);ctx.fillStyle='#6f6a8c';ctx.font="600 9.5px 'JetBrains Mono'";ctx.fillText('COLLECTED',x,y+14);ctx.restore();}};
      chartOn(sc,{type:'doughnut',data:{labels:['Collected','Pending','Overdue'],datasets:[{data:[collected,pending,overdue],backgroundColor:['#34d399','#fbbf24','#fb7185'],borderColor:'#121022',borderWidth:3,hoverOffset:8}]},
        options:{cutout:'70%',maintainAspectRatio:false,animation:{duration:reducedMotion()?0:800},plugins:{legend:{display:false},tooltip:{backgroundColor:'#17142a',borderColor:'rgba(168,139,250,.3)',borderWidth:1,padding:10,callbacks:{label:c=>' '+c.label+': '+money(c.parsed)}}}},plugins:[centerText]});
    }
  });
}

function buildRevChart(range){
  const cv=$('#revChart');
  if(!cv||!window.Chart)return;

  const rows=window.dashboardApiData?.revenue_daily||[];
  const today=new Date();
  const totals={};

  rows.forEach(row=>{
    const key=String(row.date||'');
    if(key)totals[key]=(totals[key]||0)+Number(row.total||0);
  });

  let labels=[],cur=[];

  if(range===365){
    for(let i=11;i>=0;i--){
      const d=new Date(today.getFullYear(),today.getMonth()-i,1);
      const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
      labels.push(d.toLocaleDateString('en-GB',{month:'short'}));
      cur.push(Object.entries(totals)
        .filter(([date])=>date.startsWith(key))
        .reduce((sum,[,value])=>sum+value,0));
    }
  }else{
    for(let i=range-1;i>=0;i--){
      const d=isoAdd(today,-i);
      labels.push(parseISO(d).toLocaleDateString('en-GB',{day:'2-digit',month:'short'}));
      cur.push(totals[d]||0);
    }
  }

  const ctx=cv.getContext('2d');
  const g=ctx.createLinearGradient(0,0,0,280);
  g.addColorStop(0,'rgba(168,85,247,.4)');
  g.addColorStop(.6,'rgba(99,102,241,.12)');
  g.addColorStop(1,'rgba(99,102,241,0)');

  chartOn(cv,{
    type:'line',
    data:{
      labels,
      datasets:[{
        label:'Billed',
        data:cur,
        borderColor:'#a78bfa',
        backgroundColor:g,
        fill:true,
        tension:.4,
        borderWidth:2.5,
        pointRadius:0,
        pointHoverRadius:6,
        pointHoverBackgroundColor:'#e879f9',
        pointHoverBorderColor:'#fff'
      }]
    },
    options:{
      maintainAspectRatio:false,
      interaction:{mode:'index',intersect:false},
      animation:{duration:reducedMotion()?0:650},
      scales:{
        x:{grid:{display:false},ticks:{maxTicksLimit:range===365?12:8,font:{size:10.5}}},
        y:{
          ticks:{
            callback:v=>'₹'+(v>=100000?(v/100000).toFixed(1)+'L':v>=1000?(v/1000).toFixed(0)+'k':v),
            font:{size:10.5}
          },
          grid:{color:'rgba(168,139,250,.08)'}
        }
      },
      plugins:{
        legend:{display:false},
        tooltip:{
          backgroundColor:'#17142a',
          borderColor:'rgba(168,139,250,.3)',
          borderWidth:1,
          padding:11,
          titleFont:{family:'Space Grotesk',weight:'700'},
          callbacks:{label:c=>' '+c.dataset.label+': '+money(c.parsed.y)}
        }
      }
    }
  });
}