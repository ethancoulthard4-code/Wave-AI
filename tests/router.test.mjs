import assert from 'node:assert';
import { createRequire } from 'node:module';
const { routeChat, orderFor, assertFreeModel, accessMode } = createRequire(import.meta.url)('../src/router.js');
const cfg = { groq:{key:'g'}, gemini:{key:'m'}, openrouter:{key:'o'} };
const ok = text => async () => ({ ok:true, json: async()=>({choices:[{message:{content:text}}],candidates:[{content:{parts:[{text}]}}]}) });
const fail = status => async () => ({ ok:false, status, json: async()=>({error:{message:'limit'}}) });
// own keys, quick -> Groq first
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'normal',cfg), ['groq','gemini','openrouter']);
// coding/website -> Gemini first
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'normal',cfg)[0], 'gemini');
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'website',cfg)[0], 'gemini');
// default out-of-the-box -> free proxy only
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'normal'), ['proxy']);
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'live'), ['proxy']);
assert.equal(accessMode({}).label, 'Free Built-in Mode');
assert.equal(accessMode(cfg).label, 'Custom Keys');
// 429 handoff with history intact
let seen=[];
const fetchFn = async (url,opts)=>{ seen.push(url); return url.includes('groq') ? fail(429)() : ok('from gemini')(); };
const r = await routeChat({messages:[{role:'user',content:'hello'}],mode:'normal',config:cfg,fetchFn});
assert.equal(r.provider,'gemini'); assert.equal(r.switched,true); assert.equal(seen.length,2);
// paid OpenRouter model blocked
assert.throws(()=>assertFreeModel('openrouter','openai/gpt-4o'));
assertFreeModel('openrouter','x/y:free'); assertFreeModel('openrouter','openrouter/free');
// no keys / no Echo -> free proxy, not a Settings wall
let proxySeen=[];
const proxyOk=async(url,opts)=>{ proxySeen.push({url,body:JSON.parse(opts.body)});
  return {ok:true,status:200,json:async()=>({choices:[{message:{role:'assistant',content:'proxy hi'}}],usage:{remaining_today:59,limit_today:60}})}; };
const pr=await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:{},fetchFn:proxyOk});
assert.equal(pr.provider,'proxy'); assert.equal(pr.text,'proxy hi'); assert.equal(pr.providerLabel,'Free Built-in Mode');
assert.match(proxySeen[0].url,/wave-ai-proxy\.echochatuk\.workers\.dev\/v1\/chat\/completions/);
assert.equal(proxySeen[0].body.mode,'quick');
assert.ok(!/groq|gemini|openrouter/i.test(pr.text+pr.providerLabel));
// live clock context (1.0.1): fresh per message, merged into system, original untouched
const { liveContext, withLiveContext } = createRequire(import.meta.url)('../src/clock.js');
const fixed = new Date('2026-12-30T23:49:32Z');
assert.match(liveContext(fixed, 'Europe/London'), /Wednesday, 30 December 2026.*23:49:32.*Europe\/London/);
const base = [{role:'system',content:'You are Wave.'},{role:'user',content:'what time is it?'}];
const injected = withLiveContext(base, fixed, 'Europe/London');
assert.match(injected[0].content, /You are Wave\.\n\nCurrent local date and time:/);
assert.equal(base[0].content, 'You are Wave.'); // stored history not mutated
assert.equal(withLiveContext([{role:'user',content:'hi'}], fixed, 'Europe/London')[0].role, 'system');
assert.notEqual(liveContext(new Date('2026-12-30T23:49:33Z'), 'Europe/London'), liveContext(fixed, 'Europe/London'));
// auto-updater (1.0.1): dev skip, prompt->download, downloaded->restart, publish config
const { setupUpdater } = createRequire(import.meta.url)('../src/updater.js');
assert.equal(setupUpdater({app:{isPackaged:false},dialog:{},getWindow:()=>null}).enabled,false);
let handlers={}, downloaded=0, installed=0, checks=0;
const fakeUpdater={on:(e,f)=>handlers[e]=f,downloadUpdate:async()=>downloaded++,quitAndInstall:(silent,force)=>{installed++;assert.equal(silent,true);assert.equal(force,true);},checkForUpdates:async()=>checks++};
const fakeDialog={showMessageBox:async()=>({response:0})};
const up=setupUpdater({app:{isPackaged:true},dialog:fakeDialog,getWindow:()=>({setProgressBar(){},webContents:{send(){}}}),autoUpdater:fakeUpdater});
assert.equal(up.enabled,true); assert.equal(fakeUpdater.autoDownload,true); assert.equal(checks,0);
assert.equal(typeof handlers['update-available'],'function');
await handlers['update-downloaded']({version:'1.0.2'}); assert.equal(installed,1);
import { readFileSync } from 'node:fs';
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
assert.equal(pkg.version,'1.5.0'); assert.ok(pkg.dependencies['electron-updater']);
assert.deepEqual(pkg.build.publish,[{provider:'github',owner:'ethancoulthard4-code',repo:'Wave-AI',releaseType:'release'}]);
assert.ok(pkg.build.win.target.includes('nsis'));
const wf=readFileSync(new URL('../.github/workflows/release.yml',import.meta.url),'utf8');
assert.match(wf,/windows-latest/); assert.match(wf,/electron-builder --win nsis zip --publish always/);

// 1.1.0: key testing, sanitize, friendly errors
const { testProvider, sanitizeMessages, friendlyError } = createRequire(import.meta.url)('../src/router.js');
assert.equal((await testProvider('groq','',null,async()=>{throw 0})).ok,false);
assert.match((await testProvider('groq','k','openai/gpt-oss-120b',async()=>({ok:true,json:async()=>({data:[{id:'openai/gpt-oss-120b'}]})}))).message,/works/);
assert.match((await testProvider('gemini','bad','gemini-2.5-flash',async()=>({ok:false,status:403,json:async()=>({error:{message:'bad key'}})}))).message,/rejected/);
assert.equal((await testProvider('openrouter','k','openai/gpt-4o',async()=>{throw 0})).ok,false);
assert.deepEqual(sanitizeMessages([{role:'assistant',content:'⚠️ old error'},{role:'user',content:' hi '},{role:'bogus',content:'x'}]),[{role:'user',content:'hi'}]);
assert.match(friendlyError('groq',{status:429,message:'x'}),/free limit/);

// 1.2.0 Wave Live: voice pick, speech chunks, barge-in, Whisper fallback
const LC = createRequire(import.meta.url)('../src/live-core.js');
const voices=[{name:'Microsoft Ryan Online (Natural) - English (United Kingdom)',lang:'en-GB'},
 {name:'Microsoft Sonia Online (Natural) - English (United Kingdom)',lang:'en-GB'},
 {name:'Microsoft Zira - English (United States)',lang:'en-US'}];
assert.match(LC.pickVoice(voices).name,/Sonia/); // female en-GB default, not Ryan
assert.match(LC.pickVoice([voices[0],voices[2]]).name,/Zira/); // female beats male en-GB
assert.equal(LC.pickVoice([]),null);
assert.deepEqual(LC.chunkForSpeech('Hello there. **How** are you? Fine!'),['Hello there.','How are you?','Fine!']);
assert.match(LC.cleanForSpeech('Try this:\n```js\ncode()\n```'),/code in the chat/);
assert.ok(!LC.cleanForSpeech('```js\nsecretCode()\n```').includes('secretCode'));
assert.equal(LC.rmsLevel(new Uint8Array([128,128,128])),0);
assert.ok(LC.rmsLevel(new Uint8Array([255,0,255,0]))>0.9);
assert.equal(LC.bargeInReady(0.2,400,true),true);
assert.equal(LC.bargeInReady(0.2,100,true),false); // too brief while speaking
assert.equal(LC.bargeInReady(0.08,200,false),true);
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'live',cfg),['groq','gemini','openrouter']);
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'live'),['proxy']);
const { transcribeGroq, WHISPER_MODEL } = createRequire(import.meta.url)('../src/router.js');
assert.equal(WHISPER_MODEL,'whisper-large-v3-turbo');
let whisperReq=null;
const wtext=await transcribeGroq('gsk_test',Buffer.from([1,2,3]),'audio/webm',async(url,opts)=>{
  whisperReq={url,opts}; return {ok:true,json:async()=>({text:' hello wave '})};});
assert.equal(wtext,'hello wave');
assert.match(whisperReq.url,/api\.groq\.com\/openai\/v1\/audio\/transcriptions/);
assert.equal(whisperReq.opts.headers.Authorization,'Bearer gsk_test');
assert.equal(whisperReq.opts.body.get('model'),'whisper-large-v3-turbo');
assert.equal(whisperReq.opts.body.get('file').name,'wave-live.webm');
await assert.rejects(()=>transcribeGroq('',Buffer.from([1]),'audio/webm',async()=>{throw 0}),/No Groq key/);
await assert.rejects(()=>transcribeGroq('k',Buffer.alloc(0),'audio/webm',async()=>{throw 0}),/No audio/);
await assert.rejects(()=>transcribeGroq('k',Buffer.from([1]),'audio/webm',
  async()=>({ok:false,status:429,json:async()=>({error:{message:'limit'}})})),/free limit/);
const html=readFileSync(new URL('../src/index.html',import.meta.url),'utf8');
for(const id of ['liveBtn','liveOverlay','liveOrb','liveWave','liveMute','liveInterrupt','liveEnd','liveStart'])
  assert.ok(html.includes('id="'+id+'"'),id);
assert.match(html,/turn-based voice \(not a real-time audio model/);
const renderer=readFileSync(new URL('../src/renderer.js',import.meta.url),'utf8');
assert.match(renderer,/SpeechRecognition/); assert.match(renderer,/window\.wave\.transcribe/);
assert.match(renderer,/bargeInReady/); assert.match(renderer,/speechSynthesis\.cancel/);
const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
assert.match(main,/live:transcribe/); assert.match(main,/setPermissionRequestHandler/);
assert.match(LC.fillerFor('what is the weather'),/check|moment|sec/i);
assert.notEqual(LC.fillerFor('hi',LC.fillerFor('hi')),'');
assert.ok(LC.backchannelFor(0)); assert.equal(LC.turnReady(2000,1400,1000),true);
assert.equal(LC.turnReady(1600,1400,1000),false);
assert.equal(LC.bargeInReady(0.2,230,true),true);
assert.match(renderer,/speakFiller/); assert.match(renderer,/chatPromise/); assert.match(renderer,/backchannelFor/);

// 1.4.0 Echo account mode: login/2fa cookie, wave/chat only, caps fallback
const echoMod = createRequire(import.meta.url)('../src/echo.js');
assert.equal(echoMod.ECHO_CAPS.userDaily,50); assert.equal(echoMod.ECHO_CAPS.adminDaily,200);
assert.equal(echoMod.parseSessionCookie({getSetCookie:()=>['echo_session=abc123; HttpOnly; Secure; Path=/']}),'echo_session=abc123');
let echoUrls=[];
const echoFetch=async(url,opts)=>{ echoUrls.push(url);
  if(url.endsWith('/api/login')) return {ok:true,status:200,headers:{getSetCookie:()=>['echo_session=tok; HttpOnly']},json:async()=>({user:{username:'ethan',displayName:'Ethan'}})};
  if(url.endsWith('/api/wave/chat')){ const body=JSON.parse(opts.body);
    assert.equal(opts.headers.Cookie,'echo_session=tok'); assert.equal(body.message,'hi wave');
    assert.deepEqual(body.history,[{me:true,text:'earlier'},{me:false,text:'hello'}]);
    return {ok:true,status:200,headers:{},json:async()=>({mode:'gemini',reply:'echo reply'})}; }
  throw new Error('unexpected '+url); };
const login=await echoMod.echoLogin('ethan','pw',echoFetch);
assert.equal(login.ok,true); assert.equal(login.cookie,'echo_session=tok');
assert.equal(await echoMod.echoWaveChat(login.cookie,
  [{role:'system',content:'You are Wave, a friendly AI assistant.'},{role:'user',content:'earlier'},
   {role:'assistant',content:'hello'},{role:'user',content:'hi wave'}],echoFetch),'echo reply');
assert.ok(echoUrls.every(u=>/\/api\/(login|wave\/chat)$/.test(u))); // no chats/friends/profile endpoints
const tfa=await echoMod.echoLogin('ethan','pw',async()=>({ok:true,status:200,headers:{},json:async()=>({twoFactorRequired:true,challengeToken:'ch1'})}));
assert.equal(tfa.twoFactorRequired,true);
await assert.rejects(()=>echoMod.echoWaveChat('echo_session=x',[{role:'user',content:'hi'}],
  async()=>({ok:false,status:401,headers:{},json:async()=>({error:'Log in first.'})})),/session expired/);
await assert.rejects(()=>echoMod.echoWaveChat('echo_session=x',[{role:'user',content:'x'.repeat(2001)}],
  async()=>{throw new Error('must not call')}),/too long for Echo/);
// order: Echo first when signed in, then own keys, then free proxy
const echoCfg={echo:{cookie:'echo_session=tok',enabled:true},groq:{key:'g'},gemini:{key:'m'},openrouter:{key:'o'}};
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'normal',echoCfg),['echo','groq','gemini','openrouter','proxy']);
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'normal',echoCfg),['echo','gemini','groq','openrouter','proxy']);
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'live',echoCfg),['echo','groq','gemini','openrouter','proxy']);
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'normal',{echo:{cookie:'c',enabled:false}}),['proxy']);
assert.equal(accessMode(echoCfg).label, 'Echo Account (Higher Limits)');
// Echo quota -> silent switch to own Groq key, history intact
const quotaFetch=async(url)=> url.includes('/api/wave/chat')
  ? {ok:true,status:200,headers:{},json:async()=>({mode:'offline',reason:'user_quota',dailyLimit:50})}
  : ok('groq fallback')();
const qr=await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:echoCfg,fetchFn:quotaFetch});
assert.equal(qr.provider,'groq'); assert.equal(qr.text,'groq fallback'); assert.equal(qr.switched,true);
// Echo safety reply is returned, never bypassed via own keys
const safeFetch=async(url)=> url.includes('/api/wave/chat')
  ? {ok:true,status:200,headers:{},json:async()=>({mode:'offline',reason:'safety',reply:"I can't help with that one."})}
  : ok('bypass')();
const sr=await routeChat({messages:[{role:'user',content:'bad'}],mode:'normal',config:echoCfg,fetchFn:safeFetch});
assert.equal(sr.provider,'echo'); assert.match(sr.text,/can't help/);
// Echo-only config works pre-setup; no config error mentions Echo sign-in
const er=await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:{echo:{cookie:'echo_session=tok'}},
  fetchFn:async()=>({ok:true,status:200,headers:{},json:async()=>({mode:'gemini',reply:'only echo'})})});
assert.equal(er.text,'only echo');
await assert.rejects(()=>routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:{},
  fetchFn:async()=>({ok:false,status:429,json:async()=>({error:'slow down',code:'RATE_LIMIT'})})}),/Sign in with Echo/);
for(const id of ['echoUsername','echoPassword','echoLoginBtn','echo2faBtn','echoLogoutBtn','echoEnabled','bannerEcho'])
  assert.ok(html.includes('id="'+id+'"'),id);
assert.match(html,/never accesses your Echo chats, friends or profile/);
assert.match(main,/echo:login/); assert.match(main,/cookieEnc/);
assert.ok(!/passwordEnc|echo.*password.*saveConfig/i.test(main)); // password never stored
const echoSrc=readFileSync(new URL('../src/echo.js',import.meta.url),'utf8');
assert.ok(!/api\/(chats|friends|me|people|sync)/.test(echoSrc));
assert.ok(!/AIza|GEMINI_API_KEY|gsk_/.test(echoSrc)); // no embedded secrets

// 1.5.0 free built-in proxy: default mode, priority/fallback, 429, Live, no provider labels
const proxyMod = createRequire(import.meta.url)('../src/proxy.js');
assert.equal(proxyMod.PROXY_BASE, 'https://wave-ai-proxy.echochatuk.workers.dev');
assert.equal(proxyMod.proxyModeFor('normal', false), 'quick');
assert.equal(proxyMod.proxyModeFor('website', false), 'coding');
assert.equal(proxyMod.proxyModeFor('live', false), 'live');
assert.equal(proxyMod.proxyModeFor('normal', true), 'coding');
const health = await proxyMod.proxyHealth(async (url) => {
  assert.match(url, /\/health$/);
  return { ok:true, status:200, json:async()=>({ ok:true, providers:{ groq:true, gemini:false, openrouter:true },
    limits:{ perIpPerMinute:12, perIpPerDay:60, globalPerDay:1000 } }) };
});
assert.equal(health.ok, true); assert.equal(health.limits.perIpPerDay, 60);
assert.equal(health.providers, undefined); // UI never receives upstream provider flags

// coding / website / live map onto the proxy contract
let modeBodies=[];
const modeFetch=async(url,opts)=>{ modeBodies.push(JSON.parse(opts.body).mode);
  return {ok:true,status:200,json:async()=>({choices:[{message:{content:'ok'}}]})}; };
await routeChat({messages:[{role:'user',content:'make me a website'}],mode:'normal',config:{},fetchFn:modeFetch});
await routeChat({messages:[{role:'user',content:'hi'}],mode:'website',config:{},fetchFn:modeFetch});
await routeChat({messages:[{role:'user',content:'hi'}],mode:'live',config:{},fetchFn:modeFetch});
assert.deepEqual(modeBodies, ['coding','coding','live']);

// own keys never call the proxy
let keyUrls=[];
const keysOnly=await routeChat({messages:[{role:'user',content:'hello'}],mode:'normal',config:cfg,
  fetchFn:async(url)=>{ keyUrls.push(url); return ok('from groq')(); }});
assert.equal(keysOnly.provider,'groq');
assert.ok(keyUrls.every(u=>!u.includes('workers.dev')));

// Echo quota + no own keys -> free proxy fallback
const echoThenProxy=await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',
  config:{echo:{cookie:'echo_session=tok',enabled:true}},
  fetchFn:async(url)=> url.includes('/api/wave/chat')
    ? {ok:true,status:200,headers:{},json:async()=>({mode:'offline',reason:'user_quota'})}
    : {ok:true,status:200,json:async()=>({choices:[{message:{content:'proxy fallback'}}]})}});
assert.equal(echoThenProxy.provider,'proxy'); assert.equal(echoThenProxy.text,'proxy fallback'); assert.equal(echoThenProxy.switched,true);

// Echo fail + own key fail -> proxy
const echoKeyProxy=await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:echoCfg,
  fetchFn:async(url)=>{
    if(url.includes('/api/wave/chat')) return {ok:true,status:200,headers:{},json:async()=>({mode:'offline',reason:'throttled'})};
    if(url.includes('workers.dev')) return {ok:true,status:200,json:async()=>({choices:[{message:{content:'last resort'}}]})};
    return fail(429)();
  }});
assert.equal(echoKeyProxy.provider,'proxy'); assert.equal(echoKeyProxy.text,'last resort');

// proxy 429 -> friendly invite, no upstream provider names
try {
  await routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:{},
    fetchFn:async()=>({ok:false,status:429,json:async()=>({error:'Too many requests from Groq',code:'RATE_LIMIT'})})});
  assert.fail('expected rate limit');
} catch (e) {
  assert.match(e.message, /Sign in with Echo/);
  assert.match(e.message, /free key/);
  assert.equal(e.code, 'RATE_LIMIT');
  assert.ok(!/groq|gemini|openrouter/i.test(e.message));
}
await assert.rejects(()=>routeChat({messages:[{role:'user',content:'hi'}],mode:'live',config:{},
  fetchFn:async()=>({ok:false,status:503,json:async()=>({error:"Free built-in mode isn't activated yet.",code:'NO_PROVIDERS'})})}),
  /Free built-in mode/);

assert.match(friendlyError('proxy',{status:429,code:'RATE_LIMIT',message:'x'}),/Sign in with Echo/);
assert.ok(!/groq|gemini|openrouter/i.test(friendlyError('proxy',{status:429,message:'Groq limit'})));

for (const id of ['modeLine','accessModeLine']) assert.ok(html.includes('id="'+id+'"'), id);
assert.match(html, /Free Built-in Mode/);
assert.match(html, /Echo Account \(Higher Limits\)|higher limits/);
assert.match(renderer, /Free Built-in Mode/);
assert.match(renderer, /Custom Keys|access\?\.label/);
assert.ok(!/if\(!any\) openSettings/.test(renderer));
assert.ok(!/Live needs one to answer/.test(renderer));
assert.match(main, /proxy:health/);
assert.match(main, /accessMode/);
const proxySrc=readFileSync(new URL('../src/proxy.js',import.meta.url),'utf8');
assert.ok(!/AIza|GEMINI_API_KEY|gsk_/.test(proxySrc));
assert.ok(!/Groq|Gemini|OpenRouter/.test(html.match(/id="msgs"[\s\S]*id="form"/)?.[0] || ''));
assert.match(html, /Ask Wave/);
console.log('router+clock+updater+live+echo+proxy tests: pass');

