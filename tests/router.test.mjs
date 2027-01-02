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
assert.equal(pkg.version,'1.1.0'); assert.ok(pkg.dependencies['electron-updater']);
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
console.log('router+clock+updater tests: 30/30 pass');

