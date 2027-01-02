const $ = s => document.querySelector(s);
// Live clock in the header, ticking every second (1.0.1).
function tickClock(){
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(now);
  const time = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);
  const el = $('#clock'); if(el) el.textContent = `🕐 ${date} · ${time}`;
}
tickClock(); setInterval(tickClock, 1000);
let chats = JSON.parse(localStorage.getItem('wave-chats') || '[]');
let current = chats[0]?.id || null;
const save = () => localStorage.setItem('wave-chats', JSON.stringify(chats));
const cur = () => chats.find(c => c.id === current);
function esc(s){return s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function renderText(t){ // code blocks with copy, everything else escaped
  return t.split(/```(\w*)\n?([\s\S]*?)```/g).map((part,i,arr)=>{
    if(i%3===2) return `<pre><button class="copy">Copy</button><code>${esc(part)}</code></pre>`;
    if(i%3===1) return '';
    return esc(part).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>');
  }).join('');
}
function render(){
  $('#chats').innerHTML = chats.map(c=>`<button class="chat-item ${c.id===current?'active':''}" data-id="${c.id}">${c.project?'📁 '+esc(c.project)+' · ':''}${esc(c.title||'New chat')}</button>`).join('');
  document.querySelectorAll('.chat-item').forEach(b=>b.onclick=()=>{current=b.dataset.id;render()});
  const c = cur(); $('#title').textContent = c?.title || 'New chat';
  $('#msgs').innerHTML = (c?.messages||[]).map(m=>
    `<div class="msg ${m.role==='user'?'user':'ai'}">${renderText(m.content)}${m.meta&&localStorage.getItem('wave-debug')==='1'?`<div class="meta">${esc(m.meta)}</div>`:''}</div>`).join('')
    || '<div class="msg ai">Hi, I\'m Wave. Ask me anything — or turn on Website-help mode and tell me what site you want to make. For higher limits, sign in with Echo or add your own free key in Settings.</div>';
  document.querySelectorAll('.copy').forEach(b=>b.onclick=()=>{navigator.clipboard.writeText(b.nextElementSibling.textContent);b.textContent='Copied!';setTimeout(()=>b.textContent='Copy',1200)});
  $('#msgs').scrollTop = $('#msgs').scrollHeight;
}
$('#new').onclick=()=>{const c={id:Date.now()+'',title:'New chat',messages:[]};chats.unshift(c);current=c.id;save();render();$('#input').focus()};
const SYSTEM = { normal:'You are Wave, a friendly AI assistant. Be clear and helpful. Use code blocks for code.',
  website:'You are Wave in Website-help mode, helping a beginner (possibly a young teen) build a website. Explain simply, step by step, one stage at a time. When giving code, give complete ready-to-save files (e.g. a full index.html) in code blocks and say exactly what to name the file and how to open it. Keep each step small and encouraging. Never ask for personal details, passwords or payment.' };
$('#form').onsubmit = async e => {
  e.preventDefault(); const text = $('#input').value.trim(); if(!text) return;
  if(!cur()) $('#new').onclick();
  const c = cur(); c.messages.push({role:'user',content:text});
  if(c.title==='New chat') c.title = text.slice(0,42);
  $('#input').value=''; save(); render();
  $('#send').disabled = true; $('#send').textContent = 'Thinking…';
  const mode = $('#websiteMode').checked ? 'website' : 'normal';
  const history = [{role:'system',content:SYSTEM[mode]}, ...c.messages.slice(-30).map(m=>({role:m.role,content:m.content}))];
  const r = await window.wave.chat(history, mode);
  if(r.ok) c.messages.push({role:'assistant',content:r.text,
    meta:`${r.providerLabel} · ${r.model}${r.switched?' · switched':''}`});
  else c.messages.push({role:'assistant',content:'⚠️ '+r.error});
  save(); render(); $('#send').disabled=false; $('#send').textContent='Send'; $('#input').focus();
};
$('#input').onkeydown = e => { if(e.key==='Enter' && !e.shiftKey){e.preventDefault();$('#form').requestSubmit()} };
async function refreshEchoUI(){
  const cfg = await window.wave.getConfig(); const e = cfg.echo || {};
  const anyKey = ['groq','gemini','openrouter'].some(id=>cfg[id]?.hasKey);
  const modeLabel = cfg.access?.label || 'Free Built-in Mode';
  const modeLine = document.querySelector('#modeLine'); if(modeLine) modeLine.textContent = modeLabel;
  const accessLine = document.querySelector('#accessModeLine'); if(accessLine) accessLine.textContent = 'Active mode: ' + modeLabel;
  document.querySelector('#setupBanner').style.display = 'none';
  document.querySelector('#echoLine').textContent = e.signedIn
    ? 'Echo: signed in as ' + (e.username||'you') + (e.enabled===false ? ' (Echo Wave off)' : ' · higher limits')
    : (anyKey ? 'Using your own keys. Sign in with Echo for higher limits.' : 'Free built-in mode. Sign in with Echo for higher limits.');
  document.querySelector('#echoStatus').textContent = e.signedIn
    ? 'Signed in to Echo as ' + (e.username||'you') + ' ✓ Caps: 50/day (200 admin), 6/minute.'
    : 'Not signed in to Echo. Wave still works in free built-in mode.';
  document.querySelector('#echoLoginForm').style.display = e.signedIn ? 'none' : 'block';
  document.querySelector('#echoSignedIn').style.display = e.signedIn ? 'block' : 'none';
  document.querySelector('#echoEnabled').checked = e.enabled !== false;
  return cfg;
}
async function openSettings(){
  const cfg = await refreshEchoUI();
  for(const id of ['groq','gemini','openrouter']){
    $('#'+id+'Model').value = cfg[id].model;
    $('#'+id+'Key').placeholder = cfg[id].hasKey ? 'Saved ✓ — paste to replace' : $('#'+id+'Key').placeholder;
    $('#'+id+'Key').value='';
  }
  $('#settings').showModal();
}
$('#settingsBtn').onclick = openSettings;
$('#updateBtn').onclick = async () => { const r = await window.wave.checkUpdate(); $('#updateLine').textContent = r.message; };
$('#closeSettings').onclick = () => $('#settings').close();
$('#saveSettings').onclick = async () => {
  const out={}; for(const id of ['groq','gemini','openrouter'])
    out[id]={key:$('#'+id+'Key').value, model:$('#'+id+'Model').value};
  await window.wave.setConfig(out); $('#statusLine').textContent='Saved ✓ Tap Test on a provider to check it works, then close.'; await refreshEchoUI();
};
document.querySelectorAll('[data-open]').forEach(a=>a.onclick=e=>{e.preventDefault();window.wave.open(a.dataset.open)});
if(!chats.length) $('#new').onclick(); else render();

// --- Wave AI 1.0 extras: preview/export, attachments, debug toggle, onboarding ---
document.addEventListener('click', e=>{
  const pre=e.target.closest('pre'); if(!pre) return;
  const code=pre.querySelector('code')?.textContent||'';
  if(e.target.classList.contains('preview')){
    const d=document.createElement('dialog'); d.style.cssText='width:min(1000px,94vw);height:82vh;padding:10px';
    d.innerHTML='<div class="row" style="justify-content:space-between"><b>Website preview</b><button class="closePreview">Close</button></div>'; d.querySelector('.closePreview').onclick=()=>d.close();
    const f=document.createElement('iframe'); f.sandbox='allow-scripts'; f.style.cssText='width:100%;height:calc(100% - 50px);border:0;background:#fff;border-radius:10px';
    f.srcdoc=code; d.appendChild(f); document.body.appendChild(d); d.showModal();
  }
  if(e.target.classList.contains('export')){
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([code],{type:'text/html'}));
    a.download='index.html'; a.click(); URL.revokeObjectURL(a.href);
  }
});
const _render=render;
render=function(){ _render();
  document.querySelectorAll('#msgs pre').forEach(pre=>{
    const code=pre.querySelector('code')?.textContent||'';
    if(/<(!doctype|html|body|div|h1)[\s>]/i.test(code) && !pre.querySelector('.preview')){
      pre.insertAdjacentHTML('beforeend','<button class="copy preview" style="right:118px">▶ Preview</button><button class="copy export" style="right:62px">Export</button>');
    }});
};
render();
$('#attachBtn').onclick=()=>$('#attach').click();
$('#attach').onchange=async e=>{
  for(const f of e.target.files){
    if(f.size>200000){alert(f.name+' is too big (200KB max for text files)');continue}
    const t=await f.text();
    $('#input').value += `\n\n--- Attached file: ${f.name} ---\n${t}\n--- end of ${f.name} ---\n`;
  } e.target.value=''; $('#input').focus();
};
$('#debugToggle').checked = localStorage.getItem('wave-debug')==='1';
$('#debugToggle').onchange=e=>{localStorage.setItem('wave-debug',e.target.checked?'1':'0');render()};
refreshEchoUI().then(cfg=>{
  $('#statusLine').textContent='Status: '+(cfg.access?.label||'Free Built-in Mode')+' · '
    + ['groq','gemini','openrouter'].map(id=>`${id} ${cfg[id]?.hasKey?'key saved ✓':'no key'}`).join(' · ')
    + ' · echo ' + (cfg.echo?.signedIn ? 'signed in ✓' : 'not signed in');
});
document.querySelector('#bannerEcho').onclick=async()=>{ await openSettings(); document.querySelector('#echoUsername').focus(); };
document.querySelector('#echoLoginBtn').onclick=async()=>{
  const msg=document.querySelector('#echoLoginMsg'); msg.textContent='Signing in…';
  const r=await window.wave.echoLogin(document.querySelector('#echoUsername').value, document.querySelector('#echoPassword').value);
  document.querySelector('#echoPassword').value='';
  if(r.twoFactorRequired){ document.querySelector('#echo2faRow').style.display='block'; msg.textContent=r.message; document.querySelector('#echo2faCode').focus(); return; }
  msg.textContent=(r.ok?'✅ ':'⚠️ ')+r.message; if(r.ok) await refreshEchoUI();
};
document.querySelector('#echo2faBtn').onclick=async()=>{
  const msg=document.querySelector('#echoLoginMsg'); msg.textContent='Verifying…';
  const r=await window.wave.echo2fa(document.querySelector('#echo2faCode').value);
  document.querySelector('#echo2faCode').value='';
  msg.textContent=(r.ok?'✅ ':'⚠️ ')+r.message;
  if(r.ok){ document.querySelector('#echo2faRow').style.display='none'; await refreshEchoUI(); }
};
document.querySelector('#echoLogoutBtn').onclick=async()=>{ await window.wave.echoLogout(); await refreshEchoUI(); };
document.querySelector('#echoEnabled').onchange=async e=>{ await window.wave.echoSetEnabled(e.target.checked); await refreshEchoUI(); };

$('#projectBtn').onclick=()=>{ if(!cur())return;
  const p=window.prompt?null:null; const nameEl=document.querySelector('#input'); cur().project=cur().project?'':'Project';
  save(); render(); };

if (window.wave?.onUpdateProgress) window.wave.onUpdateProgress(p => { const el = document.querySelector('#updateLine'); if (el) el.textContent = p < 100 ? `Updating in background… ${p}%` : 'Update ready — restart to finish.'; });

document.querySelector('#bannerSettings').onclick=openSettings;
window.wave.version().then(v=>document.querySelector('#versionLine').textContent='Wave AI '+v);
document.querySelectorAll('[data-test]').forEach(b=>b.onclick=async()=>{
  const id=b.dataset.test, out=document.querySelector('#'+id+'Test');
  out.textContent='Testing…'; b.disabled=true;
  const res=await window.wave.testKey(id,document.querySelector('#'+id+'Key').value,document.querySelector('#'+id+'Model').value);
  out.textContent=(res.ok?'✅ ':'⚠️ ')+res.message; b.disabled=false;
});
if(window.wave.onUpdateStatus) window.wave.onUpdateStatus(s=>{document.querySelector('#updateLine').textContent=s;});

// ================= Wave Live voice chat (1.3.0) =================
// Turn-based live voice: Web Speech recognition if the runtime offers it,
// otherwise record -> Groq Whisper (free) via main. Replies via the existing
// free router, spoken sentence-by-sentence with a female en-GB voice default.
// Barge-in: talk over Wave (mic level) or tap Interrupt.
(function(){
const LC = window.WaveLiveCore;
const ov=$('#liveOverlay'), statusEl=$('#liveStatus'), capEl=$('#liveCaption');
const startBtn=$('#liveStart'), muteBtn=$('#liveMute'), intBtn=$('#liveInterrupt'), endBtn=$('#liveEnd');
let live={on:false,state:'idle',muted:false,stream:null,ctx:null,analyser:null,recog:null,recogOn:false,
  useFallback:false,recorder:null,chunks:[],recording:false,speechStart:0,lastLoud:0,loudStreak:0,
  gen:0,voice:null,levels:[],raf:0,lastFinal:'',lastFinalAt:0,speakingText:'',lastFiller:'',backchannelAt:0,backchannelN:0,userTalkStart:0};
function setState(s,label){ live.state=s; ov.className='open '+(s==='muted'?'muted':s);
  statusEl.textContent=label||({listening:'Listening… just talk',thinking:'Wave is thinking…',speaking:'Wave is speaking — talk to interrupt',muted:'Muted',idle:'Wave Live'}[s]||s);
  intBtn.disabled=!(s==='speaking'||s==='thinking'); }
function caption(html){ capEl.innerHTML=html; }
function pickLiveVoice(){ if(!live.voice) live.voice=LC.pickVoice(window.speechSynthesis?.getVoices()||[]); return live.voice; }
if(window.speechSynthesis){ pickLiveVoice(); speechSynthesis.onvoiceschanged=()=>{live.voice=null;pickLiveVoice();}; }
function stopSpeaking(){ live.gen++; live.speakingText=''; try{speechSynthesis.cancel()}catch{} }
function speakChunks(chunks,gen){
  return new Promise(resolve=>{
    let i=0;
    const next=()=>{
      if(gen!==live.gen||!live.on) return resolve(false);
      if(i>=chunks.length) return resolve(true);
      const chunk=chunks[i++]; live.speakingText=chunk;
      caption(esc(chunk));
      const u=new SpeechSynthesisUtterance(chunk);
      const v=pickLiveVoice(); if(v){u.voice=v;u.lang=v.lang||'en-GB';} else u.lang='en-GB';
      u.rate=1.02; u.pitch=1.05;
      let done=false; const fin=()=>{if(!done){done=true;next();}};
      u.onend=fin; u.onerror=fin;
      setTimeout(fin, Math.max(4000, chunk.length*110)); // watchdog: never trap
      speechSynthesis.speak(u);
    };
    next();
  });
}
function speakFiller(text,gen){
  live.speakingText=text; caption(esc(text)); setState('thinking','Wave is checking…');
  return new Promise(resolve=>{
    if(!window.speechSynthesis) return resolve(false);
    const u=new SpeechSynthesisUtterance(text); const v=pickLiveVoice();
    if(v){u.voice=v;u.lang=v.lang||'en-GB';} else u.lang='en-GB';
    u.rate=1.08; u.pitch=1.05; let done=false; const fin=()=>{if(!done){done=true;resolve(gen===live.gen);}};
    u.onend=fin; u.onerror=fin; setTimeout(fin,3500); speechSynthesis.speak(u);
  });
}
async function handleUtterance(text){
  text=String(text||'').trim(); if(!text||!live.on||live.muted) return;
  const now=Date.now();
  if(text===live.lastFinal && now-live.lastFinalAt<3000) return;
  // Ignore Wave hearing her own TTS through the speakers.
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim();
  if(live.state==='speaking' && live.speakingText && norm(live.speakingText).includes(norm(text).slice(0,40)) && norm(text).length>8) return;
  live.lastFinal=text; live.lastFinalAt=now;
  stopSpeaking(); const gen=live.gen;
  if(!cur()) $('#new').onclick();
  const c=cur(); c.messages.push({role:'user',content:text});
  if(c.title==='New chat') c.title=text.slice(0,42);
  save(); render();
  caption('<span class="you">You:</span> '+esc(text));
  const history=[{role:'system',content:LC.LIVE_SYSTEM},
    ...c.messages.slice(-12).map(m=>({role:m.role,content:m.content}))];
  // Instant filler while the answer is fetched in parallel — no dead air.
  const filler=LC.fillerFor(text,live.lastFiller); live.lastFiller=filler;
  const chatPromise=window.wave.chat(history,'live');
  await speakFiller(filler,gen);
  if(gen!==live.gen||!live.on) return;
  setState('thinking');
  const r=await chatPromise;
  if(gen!==live.gen||!live.on) return; // interrupted while thinking
  if(!r.ok){ caption('⚠️ '+esc(r.error)); setState('listening','Something went wrong — try again'); return; }
  c.messages.push({role:'assistant',content:r.text,meta:`${r.providerLabel} · ${r.model}${r.switched?' · switched':''} · live`});
  save(); render();
  setState('speaking');
  const chunks=LC.chunkForSpeech(r.text);
  const finished=await speakChunks(chunks.length?chunks:['Done.'],gen);
  if(live.on&&!live.muted&&(finished||gen===live.gen)) setState('listening');
}
function startRecognition(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ live.useFallback=true; return false; }
  try{
    const rec=new SR(); live.recog=rec;
    rec.lang='en-GB'; rec.continuous=true; rec.interimResults=true;
    rec.onresult=e=>{
      let interim='',final='';
      for(let i=e.resultIndex;i<e.results.length;i++){
        const t=e.results[i][0].transcript;
        if(e.results[i].isFinal) final+=t; else interim+=t;
      }
      if(interim&&live.state==='listening') caption('<span class="you">You:</span> '+esc(interim)+'…');
      if(final.trim()) handleUtterance(final);
    };
    rec.onerror=e=>{
      live.recogOn=false;
      if(['network','service-not-allowed','language-not-supported','audio-capture'].includes(e.error)){
        live.useFallback=true;
        if(live.on&&!live.muted) setState(live.state==='idle'?'listening':live.state,
          live.state==='listening'?'Listening… just talk (Whisper)':undefined);
      }
    };
    rec.onend=()=>{ live.recogOn=false;
      if(live.on&&!live.muted&&!live.useFallback){ try{rec.start();live.recogOn=true;}catch{} } };
    rec.start(); live.recogOn=true; return true;
  }catch{ live.useFallback=true; return false; }
}
function startRecording(){
  if(live.recording||!live.stream||typeof MediaRecorder==='undefined') return;
  try{
    const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>MediaRecorder.isTypeSupported(m))||'';
    live.recorder=new MediaRecorder(live.stream,mime?{mimeType:mime}:undefined);
    live.chunks=[]; live.recording=true; live.speechStart=Date.now(); live.lastLoud=Date.now();
    live.recorder.ondataavailable=e=>{if(e.data.size)live.chunks.push(e.data);};
    live.recorder.onstop=async()=>{
      live.recording=false;
      const blob=new Blob(live.chunks,{type:live.recorder.mimeType||'audio/webm'});
      if(!live.on||live.muted||blob.size<1200) return;
      setState('thinking','Hearing you… transcribing');
      const buf=new Uint8Array(await blob.arrayBuffer());
      const r=await window.wave.transcribe(buf,blob.type);
      if(!live.on) return;
      if(r.ok) handleUtterance(r.text);
      else { caption('⚠️ '+esc(r.error)); setState('listening','Listening… just talk'); }
    };
    live.recorder.start(250);
  }catch{ live.recording=false; }
}
function stopRecording(send=true){
  if(live.recorder&&live.recording){ if(!send) live.recorder.onstop=null; try{live.recorder.stop()}catch{} }
  live.recording=false;
}
function drawWave(level){
  const cv=$('#liveWave'),g=cv.getContext('2d'); if(!g) return;
  live.levels.push(level); if(live.levels.length>72) live.levels.shift();
  g.clearRect(0,0,480,480); g.strokeStyle='rgba(62,230,196,.85)'; g.lineWidth=5; g.lineCap='round';
  const cx=240,cy=240;
  live.levels.forEach((lv,i)=>{
    const a=(i/72)*Math.PI*2, r0=196, r1=196+Math.min(38,lv*260);
    g.beginPath(); g.moveTo(cx+Math.cos(a)*r0,cy+Math.sin(a)*r0);
    g.lineTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1); g.stroke();
  });
  $('#liveOrbWrap').style.transform='scale('+(1+Math.min(.12,level*.7))+')';
}
function levelLoop(){
  if(!live.on) return;
  let level=0;
  if(live.analyser){
    const data=new Uint8Array(live.analyser.fftSize);
    live.analyser.getByteTimeDomainData(data);
    level=LC.rmsLevel(data);
  }
  drawWave(live.muted?0:level);
  const now=Date.now();
  if(!live.muted&&level>=0.07){ if(!live.loudStreak) live.loudStreak=now; live.lastLoud=now; }
  else if(level<0.04) live.loudStreak=0;
  const streak=live.loudStreak?now-live.loudStreak:0;
  // Barge-in while Wave speaks/thinks
  if((live.state==='speaking'||live.state==='thinking')&&LC.bargeInReady(level,streak,true)){
    stopSpeaking(); setState('listening','Listening… just talk');
    if(live.useFallback) startRecording();
    live.loudStreak=0;
  }
  // Backchannel nod while user talks a while: visual only while recording
  // (spoken would contaminate Whisper), caption shows Wave is following.
  if(live.state==='listening'&&!live.muted&&level>=0.055){
    if(!live.userTalkStart) live.userTalkStart=now;
    if(now-live.userTalkStart>3500&&now-live.backchannelAt>5000){
      live.backchannelAt=now; const bc=LC.backchannelFor(live.backchannelN++);
      statusEl.textContent=bc+' Listening…';
      $('#liveOrbWrap').style.transform='scale(1.08)';
      setTimeout(()=>{if(live.state==='listening')statusEl.textContent='Listening… just talk';},900);
    }
  } else if(level<0.03) live.userTalkStart=0;
  // Fallback VAD recording
  if(live.useFallback&&!live.muted&&live.state==='listening'){
    if(!live.recording&&level>=0.045) startRecording();
    else if(live.recording&&LC.turnReady(now,live.lastLoud,live.speechStart)) stopRecording(true);
    else if(live.recording&&now-live.speechStart>90000) stopRecording(true);
  }
  live.raf=requestAnimationFrame(levelLoop);
}
async function startLive(){
  const cfg=await window.wave.getConfig();
  try{
    live.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  }catch(e){
    caption('⚠️ Mic blocked. Allow microphone access for Wave AI in Windows Settings → Privacy → Microphone, then try again.');
    setState('idle','Microphone blocked'); return;
  }
  live.on=true; live.muted=false; live.useFallback=false;
  startBtn.disabled=true; startBtn.textContent='🎙 Live'; muteBtn.disabled=false; muteBtn.textContent='🔇 Mute';
  try{
    live.ctx=new (window.AudioContext||window.webkitAudioContext)();
    const src=live.ctx.createMediaStreamSource(live.stream);
    live.analyser=live.ctx.createAnalyser(); live.analyser.fftSize=1024; src.connect(live.analyser);
  }catch{}
  const srOk=startRecognition();
  setState('listening', srOk?'Listening… just talk':'Listening… just talk (Whisper)');
  if(!cfg.groq?.hasKey&&!srOk) caption('⚠️ No browser speech recognition here and no Groq key for Whisper — add a free Groq key in Settings to talk. Typed chat still works.');
  levelLoop();
}
function endLive(){
  live.on=false; stopSpeaking(); stopRecording(false);
  if(live.recog){ try{live.recog.onend=null;live.recog.stop();}catch{} live.recog=null; }
  if(live.stream){ live.stream.getTracks().forEach(t=>t.stop()); live.stream=null; }
  if(live.ctx){ try{live.ctx.close()}catch{} live.ctx=null; }
  cancelAnimationFrame(live.raf);
  ov.className=''; startBtn.disabled=false; startBtn.textContent='🎙 Start talking';
  muteBtn.disabled=true; intBtn.disabled=true; setState('idle'); ov.className='';
  render();
}
$('#liveBtn').onclick=()=>{ ov.className='open'; setState('idle'); caption('Tap Start talking, then just speak. You can interrupt Wave any time by talking over her.'); };
startBtn.onclick=startLive;
endBtn.onclick=endLive;
intBtn.onclick=()=>{ stopSpeaking(); if(live.on&&!live.muted){ setState('listening'); if(live.useFallback) startRecording(); } };
muteBtn.onclick=()=>{
  live.muted=!live.muted;
  if(live.stream) live.stream.getAudioTracks().forEach(t=>t.enabled=!live.muted);
  if(live.muted){ stopSpeaking(); stopRecording(false);
    if(live.recog){try{live.recog.stop()}catch{}}
    muteBtn.textContent='🎙 Unmute'; setState('muted');
  } else { muteBtn.textContent='🔇 Mute'; setState('listening');
    if(!live.useFallback&&live.recog&&!live.recogOn){try{live.recog.start();live.recogOn=true;}catch{}} }
};
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&ov.classList.contains('open')) endLive(); });
})();
