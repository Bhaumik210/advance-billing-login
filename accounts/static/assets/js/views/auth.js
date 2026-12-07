/* ========================== assets/js/views/auth.js ========================
   Sign-in (role tabs), registration with strength meter, and the
   three-step OTP password recovery.
=========================================================================== */
'use strict';

let loginPrefill=null,otpState=null;

function authBrand(){
  return `<div class="auth-brand">
    <span class="halo"></span>
    <div class="float-chip" style="left:56%;top:16%;animation-delay:.4s"><i class="bi bi-qr-code" style="color:var(--mag)"></i>QR verified</div>
    <div class="float-chip" style="left:66%;top:44%;animation-delay:1.6s"><i class="bi bi-file-earmark-pdf" style="color:var(--blu)"></i>PDF in one click</div>
    <div class="float-chip" style="left:50%;top:72%;animation-delay:2.8s"><i class="bi bi-currency-rupee" style="color:var(--grn)"></i>GST ready</div>
    <div class="d-flex align-items-center gap-3">
      ${logoSVG(120,true)}
      <div class="brand-name" style="font-size:1.2em"><b style="font-size:22px">Advance</b><span class="grad-text" style="font-size:18px">Billing System</span><span class="qr-chip"><i class="bi bi-qr-code"></i> with QR</span></div>
    </div>
    <h2 class="auth-h">Every bill, <span class="grad-text">verifiable in one scan.</span></h2>
    <p class="mut" style="max-width:440px">GST-ready invoicing with a verification QR baked into every preview and PDF — plus products, customers, reports and role-based access.</p>
    <div class="auth-features mt-3">
      <div class="auth-feature"><span class="icon-tile sm it-vio"><i class="bi bi-qr-code-scan"></i></span><div><div class="fw-bold small2">Scan-to-verify invoices</div><div class="tiny dim">Each QR encodes ID, customer, items, date &amp; total.</div></div></div>
      <div class="auth-feature"><span class="icon-tile sm it-blu"><i class="bi bi-file-earmark-pdf"></i></span><div><div class="fw-bold small2">Branded PDF exports</div><div class="tiny dim">A4 tax invoices &amp; collection reports with your logo.</div></div></div>
      <div class="auth-feature"><span class="icon-tile sm it-mag"><i class="bi bi-shield-lock"></i></span><div><div class="fw-bold small2">Admin &amp; Distributor roles</div><div class="tiny dim">Session-based access with protected routes.</div></div></div>
    </div>
    <div class="auth-stats d-flex gap-4 mt-4">
      ${[['2,400+','invoices verified'],['99.98%','scan match rate'],['12s','average billing time']].map(([v,l])=>`<div><div class="disp fw-bold grad-text" style="font-size:21px">${v}</div><div class="tiny dim">${l}</div></div>`).join('')}
    </div>
  </div>`;
}

function vLogin(role){
  role=role==='distributor'?'distributor':'admin';
  const pre=loginPrefill;loginPrefill=null;
  mount(`<div class="auth-wrap">${authBrand()}
    <div class="auth-form-side"><div class="glass auth-card rv in" id="loginCard">
      <h3 class="disp fw-bold mb-1" style="font-size:22px">Welcome back</h3>
      <div class="small2 mut mb-3">Sign in to your billing workspace.</div>
      ${pre?.registered?`<div class="alert2 al-ok mb-3"><i class="bi bi-check-circle-fill"></i><span>Account created — sign in with your new credentials.</span></div>`:''}
      <div class="seg mb-3" role="tablist">
        <button class="${role==='admin'?'on':''}" data-action="auth-tab" data-form="login" data-role="admin"><i class="bi bi-shield-check"></i>Admin</button>
        <button class="${role==='distributor'?'on':''}" data-action="auth-tab" data-form="login" data-role="distributor"><i class="bi bi-truck"></i>Distributor</button>
      </div>
      <form id="loginForm" novalidate>
        <input type="hidden" name="role" value="${role}">
        <div class="mb-3"><label class="form-label">Email</label><div class="input-group"><span class="input-group-text"><i class="bi bi-envelope"></i></span><input class="form-control" name="email" value="${esc(pre?.email||'')}" placeholder="you@company.in" autocomplete="username"><div class="invalid-feedback">Enter a valid email.</div></div></div>
        <div class="mb-2"><label class="form-label">Password</label><div class="input-group"><span class="input-group-text"><i class="bi bi-lock"></i></span><input class="form-control" type="password" name="pass" id="loginPass" placeholder="••••••••" autocomplete="current-password"><button type="button" class="input-group-text" data-action="toggle-pass" data-target="loginPass" style="cursor:pointer" aria-label="Show password"><i class="bi bi-eye"></i></button><div class="invalid-feedback">Password required.</div></div></div>
        <div class="d-flex justify-content-between align-items-center mb-3">
          <div class="form-check small2"><input class="form-check-input" type="checkbox" id="remember" checked><label class="form-check-label mut" for="remember">Remember me</label></div>
          <a href="#/forgot" class="small2">Forgot password?</a>
        </div>
        <div class="alert2 al-err mb-3" id="loginErr" hidden><i class="bi bi-x-circle-fill"></i><span id="loginErrMsg"></span></div>
        <button class="btn btn-grad w-100 py-2" type="submit"><i class="bi bi-box-arrow-in-right me-2"></i>Sign in as ${role==='admin'?'Admin':'Distributor'}</button>
      </form>
      <div class="mt-3 p-2 rounded-3" style="background:rgba(139,92,246,.07);border:1px dashed var(--line2)">
        <div class="tiny mono dim mb-2">DEMO CREDENTIALS — ONE-CLICK FILL</div>
        <div class="d-flex flex-wrap gap-2">
          <button class="chip" data-action="fill-demo" data-role="admin"><i class="bi bi-shield-check tiny"></i>admin@advancebilling.in · admin123</button>
          <button class="chip" data-action="fill-demo" data-role="distributor"><i class="bi bi-truck tiny"></i>priya@advancebilling.in · distro123</button>
        </div>
      </div>
      <div class="text-center small2 mut mt-3">New here? <a href="#/register/${role}">Create an account</a></div>
    </div></div>
  </div>`,(signal)=>{
    const f=$('#loginForm');
    f.addEventListener('submit',async e=>{
      e.preventDefault();

      const email=f.elements.email.value.trim();
      const pass=f.elements.pass.value;
      const r=f.elements.role.value;
      let ok=true;

      f.elements.email.classList.toggle('is-invalid',!emailOK(email));
      if(!emailOK(email))ok=false;
      f.elements.pass.classList.toggle('is-invalid',!pass);
      if(!pass)ok=false;
      if(!ok)return;

      const button=f.querySelector('button[type="submit"]');
      const err=m=>{
        const box=$('#loginErr');
        box.hidden=false;
        $('#loginErrMsg').textContent=m;
        const c=$('#loginCard');
        c.classList.remove('shake');
        void c.offsetWidth;
        c.classList.add('shake');
        toast('error','Sign-in failed',m);
      };

      button.disabled=true;
      button.innerHTML='<span class="spinner-border spinner-border-sm me-2"></span>Signing in...';

      try{
        const endpoint=r==='admin'
          ?'/api/auth/admin/login/'
          :'/api/auth/distributor/login/';

        const {data}=await djangoRequest(endpoint,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({email,password:pass})
        });

        if(!data?.ok||!data.user){
          throw new Error(data?.message||'Login could not be completed.');
        }

        if(data.user.role!==r){
          throw new Error('Account role does not match the selected login tab.');
        }

        const user={
          id:'django-'+(data.user.username||data.user.email||email),
          email:data.user.email||email,
          name:data.user.name||data.user.username||email,
          role:data.user.role,
          phone:data.user.phone||'',
          business:data.user.business||''
        };

        DB.users=DB.users.filter(
          u=>u.email.toLowerCase()!==user.email.toLowerCase()
        );
        DB.users.push(user);

        DB.session={
          email:user.email,
          role:user.role,
          exp:Date.now()+30*864e5
        };

        persist();

        toast('success','Welcome back, '+user.name.split(' ')[0]+'!',
          user.role==='admin'?'Admin access granted.':'Distributor workspace ready.');

        location.hash='#/dashboard';

      }catch(error){
        err(error.message||'Unable to connect to the server.');
      }finally{
        if(button.isConnected){
          button.disabled=false;
          button.innerHTML=`<i class="bi bi-box-arrow-in-right me-2"></i>Sign in as ${r==='admin'?'Admin':'Distributor'}`;
        }
      }
    },{signal});
  });
}

function strengthMeter(input,meter,label,signal){
  const calc=v=>{let s=0;if(v.length>=8)s++;if(v.length>=12)s++;if(/[a-z]/.test(v)&&/[A-Z]/.test(v))s++;if(/\d/.test(v))s++;if(/[^A-Za-z0-9]/.test(v))s++;return Math.min(4,s);};
  const cols=['#fb7185','#fbbf24','#a3e635','#34d399'],labs=['Weak','Fair','Good','Strong'];
  input.addEventListener('input',()=>{
    const s=input.value?calc(input.value):0;
    $$('#'+meter+' i').forEach((seg,i)=>seg.style.background=i<s?cols[s-1]:'rgba(255,255,255,.08)');
    $('#'+label).textContent=input.value?labs[Math.max(0,s-1)]:'—';
  },{signal});
}

function vRegister(role){
  role=role==='distributor'?'distributor':'admin';
  mount(`<div class="auth-wrap">${authBrand()}
    <div class="auth-form-side"><div class="glass auth-card rv in">
      <h3 class="disp fw-bold mb-1" style="font-size:22px">Create account</h3>
      <div class="small2 mut mb-3">Registration stores your profile and returns you to sign-in.</div>
      <div class="seg mb-3">
        <button class="${role==='admin'?'on':''}" data-action="auth-tab" data-form="register" data-role="admin"><i class="bi bi-shield-check"></i>Admin</button>
        <button class="${role==='distributor'?'on':''}" data-action="auth-tab" data-form="register" data-role="distributor"><i class="bi bi-truck"></i>Distributor</button>
      </div>
      <form id="regForm" novalidate>
        <input type="hidden" name="role" value="${role}">
        <div class="row g-3">
          <div class="col-12"><label class="form-label">Full name *</label><input class="form-control" name="name" placeholder="Aarav Mehta"><div class="invalid-feedback">Min 2 characters.</div></div>
          <div class="col-md-6"><label class="form-label">Email *</label><input class="form-control" name="email" placeholder="you@company.in"><div class="invalid-feedback">Valid, unique email required.</div></div>
          <div class="col-md-6"><label class="form-label">Phone *</label><div class="input-group"><span class="input-group-text">+91</span><input class="form-control" name="phone" maxlength="10" placeholder="10-digit mobile"></div><div class="invalid-feedback d-block" data-rp hidden>10-digit mobile required.</div></div>
          <div class="col-12"><label class="form-label">${role==='admin'?'Organisation':'Distribution business'} name</label><input class="form-control" name="company" placeholder="Advance Technologies"></div>
          <div class="col-md-6"><label class="form-label">Password *</label><input class="form-control" type="password" name="pass" id="regPass" placeholder="Min 8 characters"><div class="invalid-feedback">At least 8 characters.</div>
            <div class="meter" id="regMeter"><i></i><i></i><i></i><i></i></div><div class="tiny dim mt-1">Strength: <span id="regMeterLab">—</span></div></div>
          <div class="col-md-6"><label class="form-label">Confirm password *</label><input class="form-control" type="password" name="pass2" placeholder="Repeat password"><div class="invalid-feedback">Passwords must match.</div></div>
          <div class="col-12"><div class="form-check small2"><input class="form-check-input" type="checkbox" name="terms" id="regTerms"><label class="form-check-label mut" for="regTerms">I agree to the workspace terms &amp; fair-use policy.</label><div class="invalid-feedback">Please accept the terms.</div></div></div>
        </div>
        <button class="btn btn-grad w-100 py-2 mt-3" type="submit"><i class="bi bi-person-plus me-2"></i>Register as ${role==='admin'?'Admin':'Distributor'}</button>
      </form>
      <div class="text-center small2 mut mt-3">Already registered? <a href="#/login/${role}">Sign in</a></div>
    </div></div>
  </div>`,(signal)=>{
    const f=$('#regForm');
    f.elements.phone.addEventListener('input',e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,10),{signal});
    strengthMeter(f.elements.pass,'regMeter','regMeterLab',signal);
    f.addEventListener('submit',e=>{
      e.preventDefault();const g=n=>f.elements[n];let ok=true;
      const mark=(el,bad)=>{el.classList.toggle('is-invalid',bad);if(bad)ok=false;};
      mark(g('name'),g('name').value.trim().length<2);
      const em=g('email').value.trim();
      mark(g('email'),!emailOK(em)||DB.users.some(u=>u.email===em));
      const pBad=!phoneOK(g('phone').value);mark(g('phone'),pBad);$('[data-rp]').hidden=!pBad;
      mark(g('pass'),g('pass').value.length<8);
      mark(g('pass2'),g('pass2').value!==g('pass').value||!g('pass2').value);
      mark(g('terms'),!g('terms').checked);
      if(!ok){toast('error','Check the highlighted fields');return;}
      DB.users.push({name:g('name').value.trim(),email:em,phone:g('phone').value,pass:g('pass').value,role:g('role').value,company:g('company').value.trim(),address:'',joined:isoToday()});
      persist();
      loginPrefill={email:em,role:g('role').value,registered:true};
      toast('success','Account created','Sign in with your new credentials.');
      location.hash='#/login/'+g('role').value;
    },{signal});
  });
}

/* ---------- OTP password recovery ---------- */
function vForgot(){
  otpState=null;
  mount(`<div class="auth-wrap">${authBrand()}
    <div class="auth-form-side"><div class="glass auth-card rv in" id="fgCard">
      <h3 class="disp fw-bold mb-1" style="font-size:22px">Password recovery</h3>
      <div class="small2 mut mb-3">OTP-verified reset for Admin &amp; Distributor accounts.</div>
      <div class="steps" id="fgSteps"></div>
      <div id="fgBody"></div>
      <div class="text-center small2 mut mt-3"><a href="#/login"><i class="bi bi-arrow-left me-1"></i>Back to sign in</a></div>
    </div></div>
  </div>`,(signal)=>{fgStep1(signal);});
}
function fgSteps(n){$('#fgSteps').innerHTML=[1,2,3].map(i=>`<span class="step-dot ${i<n?'done':i===n?'on':''}">${i<n?'<i class="bi bi-check"></i>':i}</span>${i<3?'<span class="step-line"></span>':''}`).join('');}
function fgShake(){const c=$('#fgCard');c.classList.remove('shake');void c.offsetWidth;c.classList.add('shake');}
function fgStep1(signal){
  fgSteps(1);
  $('#fgBody').innerHTML=`<form id="fg1" novalidate>
    <label class="form-label">Registered email</label>
    <div class="input-group mb-3"><span class="input-group-text"><i class="bi bi-envelope"></i></span><input class="form-control" name="email" placeholder="admin@advancebilling.in"><div class="invalid-feedback">Enter a valid email.</div></div>
    <div class="alert2 al-err mb-3" id="fg1Err" hidden><i class="bi bi-x-circle-fill"></i><span>No account exists with this email.</span></div>
    <button class="btn btn-grad w-100 py-2" type="submit"><i class="bi bi-send me-2"></i>Send OTP</button>
  </form>`;
  $('#fg1').addEventListener('submit',e=>{
    e.preventDefault();const em=e.target.elements.email.value.trim();
    e.target.elements.email.classList.toggle('is-invalid',!emailOK(em));
    if(!emailOK(em))return;
    const u=DB.users.find(x=>x.email===em);
    if(!u){$('#fg1Err').hidden=false;fgShake();return;}
    sendOTP(u);fgStep2(viewAC.signal);
  },{signal});
}
function sendOTP(u){
  otpState={email:u.email,code:String(Math.floor(100000+Math.random()*900000)),exp:Date.now()+5*60e3,attempts:5,cooldown:0};
  toast('info','OTP sent (demo inbox)','Email delivery is simulated in this preview.');
}
function fgStep2(signal){
  fgSteps(2);
  $('#fgBody').innerHTML=`
  <div class="demo-mail mb-3">
    <div class="d-flex align-items-center gap-2 tiny mono" style="color:#7dd3fc"><i class="bi bi-inbox"></i>DEMO INBOX · no-reply@advancebilling.in</div>
    <div class="tiny dim mt-1">“Your Advance Billing password reset OTP” — email delivery is simulated here.</div>
    <div class="d-flex align-items-center gap-3 mt-2"><span class="code" id="otpCode">${otpState.code}</span><button class="btn btn-ghost btn-xs" data-action="copy" data-copy="${otpState.code}" aria-label="Copy OTP"><i class="bi bi-clipboard"></i></button></div>
    <div class="tiny dim mt-1">Expires in <span class="mono" id="otpExp">5:00</span> · sent to <b>${esc(otpState.email)}</b></div>
  </div>
  <label class="form-label text-center d-block">Enter the 6-digit OTP</label>
  <div class="otp-row mb-2" id="otpRow">${[...Array(6)].map((_,i)=>`<input class="otp-in" inputmode="numeric" maxlength="1" data-otp="${i}" aria-label="Digit ${i+1}">`).join('')}</div>
  <div class="alert2 al-err mb-2" id="otpErr" hidden><i class="bi bi-x-circle-fill"></i><span id="otpErrMsg"></span></div>
  <button class="btn btn-grad w-100 py-2 mb-2" id="otpVerify"><i class="bi bi-shield-check me-2"></i>Verify OTP</button>
  <div class="d-flex justify-content-between align-items-center">
    <button class="btn btn-ghost btn-xs" data-action="forgot-back"><i class="bi bi-arrow-left me-1"></i>Change email</button>
    <button class="btn btn-ghost btn-xs" id="otpResend" data-action="otp-resend"><i class="bi bi-arrow-repeat me-1"></i>Resend OTP</button>
  </div>`;
  const ins=$$('#otpRow .otp-in');
  ins.forEach((inp,i)=>{
    inp.addEventListener('input',()=>{inp.value=inp.value.replace(/\D/g,'').slice(-1);if(inp.value&&i<5)ins[i+1].focus();},{signal});
    inp.addEventListener('keydown',e=>{if(e.key==='Backspace'&&!inp.value&&i>0)ins[i-1].focus();},{signal});
    inp.addEventListener('paste',e=>{e.preventDefault();const t=(e.clipboardData.getData('text')||'').replace(/\D/g,'').slice(0,6);t.split('').forEach((ch,k)=>{if(ins[k])ins[k].value=ch;});ins[Math.min(t.length,5)].focus();},{signal});
  });
  ins[0].focus();
  otpState._expTimer=every(()=>{
    const left=Math.max(0,otpState.exp-Date.now()),el=$('#otpExp');
    if(el)el.textContent=Math.floor(left/60000)+':'+pad(Math.floor(left%60000/1000));
    if(left<=0){const b=$('#otpVerify');if(b)b.disabled=true;const e=$('#otpErr');if(e){e.hidden=false;$('#otpErrMsg').textContent='OTP expired — request a new one.';}}
  },1000);
  $('#otpVerify').addEventListener('click',()=>{
    const val=ins.map(i=>i.value).join('');
    const err=m=>{const e=$('#otpErr');e.hidden=false;$('#otpErrMsg').textContent=m;fgShake();};
    if(val.length<6){err('Enter all 6 digits.');return;}
    if(Date.now()>otpState.exp){err('OTP expired — request a new one.');return;}
    if(val!==otpState.code){
      otpState.attempts--;
      if(otpState.attempts<=0){err('Too many attempts — resend a fresh OTP.');$('#otpVerify').disabled=true;}
      else err(`Incorrect OTP — ${otpState.attempts} attempt${otpState.attempts>1?'s':''} left.`);
      toast('error','OTP verification failed');return;
    }
    clearInterval(otpState._expTimer);
    toast('success','OTP verified','Set your new password.');
    fgStep3(viewAC.signal);
  },{signal});
}
function fgStep3(signal){
  fgSteps(3);
  $('#fgBody').innerHTML=`<form id="fg3" novalidate>
    <div class="alert2 al-ok mb-3"><i class="bi bi-patch-check-fill"></i><span>Identity verified for <b>${esc(otpState.email)}</b>.</span></div>
    <label class="form-label">New password</label>
    <input class="form-control mb-1" type="password" name="pass" id="fgPass" placeholder="Min 8 characters"><div class="invalid-feedback d-block" data-fp hidden>At least 8 characters.</div>
    <div class="meter" id="fgMeter"><i></i><i></i><i></i><i></i></div><div class="tiny dim mt-1 mb-3">Strength: <span id="fgMeterLab">—</span></div>
    <label class="form-label">Confirm new password</label>
    <input class="form-control mb-3" type="password" name="pass2" placeholder="Repeat password"><div class="invalid-feedback d-block" data-fp2 hidden>Passwords must match.</div>
    <button class="btn btn-grad w-100 py-2" type="submit"><i class="bi bi-key me-2"></i>Reset password</button>
  </form>`;
  const f=$('#fg3');
  strengthMeter(f.elements.pass,'fgMeter','fgMeterLab',signal);
  f.addEventListener('submit',e=>{
    e.preventDefault();
    const p=f.elements.pass.value,p2=f.elements.pass2.value;
    const b1=p.length<8,b2=!p2||p2!==p;
    $('[data-fp]').hidden=!b1;f.elements.pass.classList.toggle('is-invalid',b1);
    $('[data-fp2]').hidden=!b2;f.elements.pass2.classList.toggle('is-invalid',b2);
    if(b1||b2)return;
    const u=DB.users.find(x=>x.email===otpState.email);u.pass=p;persist();
    loginPrefill={email:u.email,registered:false};otpState=null;
    toast('success','Password reset complete','Sign in with your new password.');
    location.hash='#/login/'+u.role;
  },{signal});
}