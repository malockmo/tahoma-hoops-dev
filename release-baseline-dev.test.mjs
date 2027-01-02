// Offline compatibility probe for the exact reviewed public v1.1 source.
// Usage: node release-baseline-dev.test.mjs /path/to/extracted-production-source
// No real backups, network, credentials, browser storage or deployment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const root=process.argv[2];assert(root,'Supply the reviewed production source directory.');
const hashes={
 'index.html':'fe350795ef4818393937279020e814c61d96b11afb225e8c77b5e03bfcbed46d',
 'manifest.json':'d12fe7e725ac34734e5d2b1983da12ef17229c04d503b641cd34d9e4a4844439',
 'sw.js':'c8b6eb930fc1e8fc531a32f9114d4d98cb0496c0ad66bbd1484cd0320afd6696',
 'version.json':'ff2faf1df86f2729c3bf187b88d6670a4e8779258db596263f37fdb4c0136c5c'
};
const files=Object.fromEntries(Object.entries(hashes).map(([name,hash])=>{const b=readFileSync(resolve(root,name));assert.equal(createHash('sha256').update(b).digest('hex'),hash,'Source baseline changed: '+name);return [name,b.toString()]}));
let count=0;const pass=s=>{count++;console.log('PASS '+s)};
const prod=files['index.html'],sw=files['sw.js'];
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i);return s.slice(i,j)};
const manifest=JSON.parse(files['manifest.json']);
assert.equal(JSON.parse(files['version.json']).version,'1.1');assert.equal(manifest.id,'./');assert.equal(manifest.scope,'./');
pass('exact source fingerprints and installed PWA identity confirmed');
const storage=new Map();let navigated='',alerts=[],confirmCalls=0,refreshes=0,consent=true,writes=0;
const ctx=vm.createContext({
 localStorage:{getItem:k=>storage.get(k)??null,setItem(k,v){storage.set(k,v);writes++}},
 URL,location:{href:'https://malockmo.github.io/tahoma-hoops/',replace:u=>{navigated=u}},
 alert:s=>alerts.push(s),confirm:()=>{confirmCalls++;return consent},refreshUpdateBanner:()=>refreshes++,
 availableVersion:'1.2-fictional-test'
});
vm.runInContext(cut(prod,'const periods=','let game=fresh()')+'\n'+cut(prod,'const storageKeys100=','try{if(localStorage.getItem')+'\n'+cut(prod,'function validBackup','async function restoreBackup')+'\n'+cut(prod,'function validExtras100','function writeRaw100')+'\n'+cut(prod,'function applyAppUpdate','async function')+'\nfunction isSolo(g){return g.mode==="solo"};\nthis.check={validBackup,validExtras100,normalizeGame,applyAppUpdate,raw100};',ctx);
const fixture=readFileSync(new URL('./v11-migration-gate.html',import.meta.url),'utf8');
const gate=vm.createContext({document:{getElementById:()=>({append(){}}),createElement:()=>({})}});
vm.runInContext(cut(fixture,"'use strict';","</script>")+"\nthis.api={backup,prepare,rollback};",gate);
const b=JSON.parse(JSON.stringify(gate.api.backup));
assert(ctx.check.validBackup(b));assert(ctx.check.validExtras100(b));
const raw=JSON.stringify(b,null,2);assert.equal(gate.api.rollback(gate.api.prepare(raw)),raw);
pass('actual v1.1 validator and strict migration gate agree on representative fictional season');
const unsupported=JSON.parse(raw);unsupported.history[0].unreviewed=true;assert(ctx.check.validBackup(unsupported));assert.throws(()=>gate.api.prepare(JSON.stringify(unsupported)));assert.equal(storage.size,0);
pass('legacy-valid but unreviewed future fields stop migration without mutation');
const values={'th-roster':b.roster,'th-game':b.game,'th-history':b.history};
for(const [k,v] of Object.entries(values))storage.set(k,JSON.stringify(v));
for(const [k,v] of Object.entries(b.preferences))if(v!==null)storage.set(k,v);
ctx.roster=b.roster;ctx.game=b.game;ctx.history=b.history;
ctx.check.applyAppUpdate();assert.equal(refreshes,1);assert.equal(confirmCalls,0);assert.equal(writes,0);assert.equal(navigated,'');
pass('actual v1.1 refuses updates during active games');
// Simulate a completed game and the exact screen normalization used by the installed app.
ctx.game={...b.game,active:false};storage.set('th-game',JSON.stringify(ctx.game));ctx.game=ctx.check.normalizeGame(ctx.game);
ctx.history=b.history.map(g=>{const h=ctx.check.normalizeGame(g);delete h.active;return h});
consent=false;ctx.check.applyAppUpdate();assert.equal(writes,0);assert.equal(navigated,'');
pass('cancelling update makes no storage changes');
consent=true;const saved=storage.get('th-history');storage.set('th-history',JSON.stringify([]));
ctx.check.applyAppUpdate();assert.match(alerts.at(-1),/Update stopped/);assert.equal(navigated,'');assert.equal(writes,0);storage.set('th-history',saved);
pass('screen/storage mismatch blocks update before making a checkpoint');
const before=Object.fromEntries(storage);ctx.check.applyAppUpdate();
assert.match(navigated,/appUpdate=1.2-fictional-test/);const checkpoint=JSON.parse(storage.get('th-recovery-v1'));assert.equal(checkpoint.raw['th-history'],before['th-history']);assert.equal(checkpoint.raw['th-game'],before['th-game']);assert.equal(checkpoint.raw['th-roster'],before['th-roster']);for(const [k,v] of Object.entries(before))assert.equal(storage.get(k),v);
pass('actual installed update flow writes verified recovery first, leaving source keys intact');
// Exercise actual service-worker navigation behavior with fake cache/fetch.
const listeners={},shell='https://malockmo.github.io/tahoma-hoops/index.html',cacheMap=new Map([[shell,new Response('fictional cached shell')]]);let online=false,networkCalls=0;
const cache={match:async k=>cacheMap.get(k),put:async(k,v)=>cacheMap.set(k,v)};
vm.runInNewContext(sw,{URL,Response,Request,self:{location:{href:'https://malockmo.github.io/tahoma-hoops/sw.js'},addEventListener:(event,fn)=>{listeners[event]=fn}},caches:{open:async()=>cache},fetch:async()=>{networkCalls++;if(!online)throw Error('offline');return new Response('fictional online shell')}});
const nav=url=>{let response;listeners.fetch({request:{method:'GET',url,mode:'navigate'},respondWith:p=>{response=p}});return response};
assert.equal(await (await nav(shell)).text(),'fictional cached shell');online=true;
assert.equal(await (await nav(shell)).text(),'fictional online shell');online=false;
assert.equal(await (await nav(shell)).text(),'fictional online shell');assert.equal(networkCalls,3);
pass('actual service worker uses network first and cached shell offline');
assert.equal(nav('https://malockmo.github.io/tahoma-hoops/version.json'),undefined);assert.equal(nav('https://malockmo.github.io/tahoma-hoops-dev/index.html'),undefined);
pass('version checks bypass cache; production SW does not intercept DEV path');
console.log('PASS '+count+' release baseline checks (simulated storage/cache only).');
