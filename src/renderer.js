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
    || '<div class="msg ai">Hi, I\'m Wave. Add a free Groq or Gemini key in Settings, then ask me anything — or turn on Website-help mode and tell me what site you want to make.</div>';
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
async function openSettings(){
  const cfg = await window.wave.getConfig();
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
  await window.wave.setConfig(out); $('#statusLine').textContent='Saved ✓ Tap Test on a provider to check it works, then close.'; const cfg2=await window.wave.getConfig(); document.querySelector('#setupBanner').style.display=Object.values(cfg2).some(c=>c.hasKey)?'none':'block';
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
window.wave.getConfig().then(cfg=>{
  const any=Object.values(cfg).some(c=>c.hasKey);
  $('#statusLine').textContent='Status: '+Object.entries(cfg).map(([id,c])=>`${id} ${c.hasKey?'key saved ✓':'no key'}`).join(' · ');
  document.querySelector('#setupBanner').style.display=any?'none':'block'; if(!any) openSettings();
});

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
