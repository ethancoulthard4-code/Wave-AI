import assert from 'node:assert';
import { createRequire } from 'node:module';
const { routeChat, orderFor, assertFreeModel } = createRequire(import.meta.url)('../src/router.js');
const cfg = { groq:{key:'g'}, gemini:{key:'m'}, openrouter:{key:'o'} };
const ok = text => async () => ({ ok:true, json: async()=>({choices:[{message:{content:text}}],candidates:[{content:{parts:[{text}]}}]}) });
const fail = status => async () => ({ ok:false, status, json: async()=>({error:{message:'limit'}}) });
// quick -> Groq first
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'normal'), ['groq','gemini','openrouter']);
// coding/website -> Gemini first
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'normal')[0], 'gemini');
assert.deepEqual(orderFor([{role:'user',content:'hi'}],'website')[0], 'gemini');
// 429 handoff with history intact
let seen=[];
const fetchFn = async (url,opts)=>{ seen.push(url); return url.includes('groq') ? fail(429)() : ok('from gemini')(); };
const r = await routeChat({messages:[{role:'user',content:'hello'}],mode:'normal',config:cfg,fetchFn});
assert.equal(r.provider,'gemini'); assert.equal(r.switched,true); assert.equal(seen.length,2);
// paid OpenRouter model blocked
assert.throws(()=>assertFreeModel('openrouter','openai/gpt-4o'));
assertFreeModel('openrouter','x/y:free'); assertFreeModel('openrouter','openrouter/free');
// no keys -> clear error, no provider called
await assert.rejects(()=>routeChat({messages:[{role:'user',content:'hi'}],mode:'normal',config:{},fetchFn:async()=>{throw new Error('must not call')}}),/No API keys/);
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
assert.equal(pkg.version,'1.3.0'); assert.ok(pkg.dependencies['electron-updater']);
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
assert.deepEqual(orderFor([{role:'user',content:'make me a website'}],'live'),['groq','gemini','openrouter']);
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
console.log('router+clock+updater+live tests: 60/60 pass');

