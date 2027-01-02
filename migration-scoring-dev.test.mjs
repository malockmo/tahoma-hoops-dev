// Offline migration/recovery integration rehearsal; no credentials, fetch, or actual browser storage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {createSyncEngine} from './sync-engine-dev.js';
import {createDevSyncStore} from './sync-store-dev.js';
const read = name => readFileSync(new URL(name,import.meta.url),'utf8');
const html=read('cloud-scoring-integration.html'), legacy=read('v11-migration-gate.html');
const cut=(s,a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start);assert(start>=0&&end>start);return s.slice(start,end)};
const clone=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>assert.deepEqual(clone(a),clone(b));
let count=0;
const pass=label=>{count++;console.log('PASS '+label)};
// Run the original legacy validation/reversibility suite, using a tiny output-only DOM.
const results=[];
const output={append(el){results.push(el.textContent)},textContent:''};
vm.runInNewContext(cut(legacy,"'use strict';","</script>"),{document:{getElementById:()=>output,createElement:()=>({})}});
assert.equal(results.filter(x=>x.startsWith('FAIL')).length,0);
assert.equal(results.length,22);
pass('22 legacy backup migration checks (schemas 1/2, exact source, unsupported fields, duplicates and rollback)');
// Extract the current integrated DEV app logic rather than recreating its validator or storage.
const storageCode=cut(html,'const previewStorage=','const recoveryKey100=');
const seasonCode=cut(html,'const seasonCanon=','const cloudKey=');
const seedCode=cut(html,'const seedRaw13=','let store13=');
const rawCode=cut(html,'function raw100()','try{if(previewStorage.getItem');
const key='tahoma-dev:cloud-scoring-integration-v1';
const fields={roster:'th-roster',game:'th-game',history:'th-history',schedule:'th-schedule-cache'};
function device(initial={}) {
 const saved=new Map(Object.entries(initial));let failNext=false,writes=0;
 const localStorage={getItem:k=>saved.get(k)??null,setItem(k,v){if(failNext){failNext=false;throw Error('quota')}saved.set(k,v);writes++},removeItem:k=>saved.delete(k)};
 function open(){
  const ctx=vm.createContext({window:{localStorage}});
  vm.runInContext(storageCode+'\nconst recoveryKey100="th-recovery-v1";\n'+rawCode+'\n'+seasonCode+'\n'+seedCode+'\nthis.app={previewStorage,raw100,snapshot100,snapshot13,empty13,validSeasonSnapshot,seasonFromRaw,seedRaw13};',ctx);
  const a=ctx.app, store=createDevSyncStore({storage:a.previewStorage,readRaw:a.raw100,snapshotFromRaw:a.snapshot13,validSnapshot:a.validSeasonSnapshot,isEmpty:a.empty13});
  return {...a,store};
 }
 return {open,saved,fail(){failNext=true},writes:()=>writes};
}
const fixture=device().open();
assert.equal(createHash('sha256').update(fixture.seedRaw13).digest('hex'),'f278a4d9cee7a1b309e001625da2c1790b3385d87e90555b0cb7b57ea1d046fd');
const legacyRaw=JSON.parse(fixture.seedRaw13),seed=clone(fixture.seasonFromRaw(legacyRaw));
assert(fixture.validSeasonSnapshot(seed));assert(seed.game.active);assert(seed.history.length>=4);
pass('actual fixed DEV seed checksum and validator match');
const prefs=Object.fromEntries(Object.entries(legacyRaw).filter(([k])=>!Object.values(fields).includes(k)));
const source={...legacyRaw}; // fake legacy top-level storage, deliberately never accessed by DEV
const d=device({...source,[key]:JSON.stringify(legacyRaw)});
let app=d.open();
const original=JSON.stringify(legacyRaw);
assert.equal(d.saved.get(key),original);same(app.store.read().local,seed);
assert.equal(d.writes(),0);
app.snapshot100('Before opening development preview');
same(JSON.parse(app.previewStorage.getItem('th-recovery-v1')).raw,app.raw100());
pass('existing fictional season opens read-only and checkpoint preserves all device fields');
let current=null,commits=0,posts=0,reads=0,loseAck=false,online=true,uid='fixture-owner';
const operations=new Map();
const session=()=>({uid,epoch:1,scope:'fictional-dev',verified:true,enrolled:true,activeTeam:true});
let serial=0;
const transport={
 async get(){reads++;return {current:clone(current)}},
 async post(owner,p){posts++;assert.equal(owner,'fixture-owner');assert(fixture.validSeasonSnapshot(p.snapshot));
  const prior=operations.get(p.operation);
  if(prior){same(prior.payload,p);return {committed:clone(prior.record),current:clone(current)}}
  if(p.expected!==(current?.revision??0))throw Object.assign(Error('conflict'),{status:409});
  current={revision:p.expected+1,operation:p.operation,snapshot:clone(p.snapshot)};commits++;
  operations.set(p.operation,{payload:clone(p),record:clone(current)});
  if(loseAck){loseAck=false;throw Error('lost acknowledgement')}
  return {committed:clone(current),current:clone(current)};
 }};
const engine=a=>createSyncEngine({session,online:()=>online,store:a.store,transport,validSnapshot:s=>a.validSeasonSnapshot(s)||a.empty13(s),isEmpty:a.empty13,operation:()=>('fictional-op-'+(++serial))});
let e=engine(app);
const assertPrefs=a=>{for(const [k,v] of Object.entries(prefs))assert.equal(a.previewStorage.getItem(k),v)};
const assertSource=()=>{for(const [k,v] of Object.entries(source))assert.equal(d.saved.get(k),v)};
assert.equal((await e.sync()).code,'not-enabled');assert.equal(posts,0);assert.equal(reads,0);
pass('opening and ordinary sync cannot enable cloud implicitly');
d.fail();assert.equal((await e.sync({start:true})).code,'unavailable');assert.equal(posts,0);same(app.store.read().local,seed);
pass('failed durable metadata write prevents any network upload');
loseAck=true;assert.equal((await e.sync({start:true})).code,'retry-pending');assert.equal(commits,1);
const pending=app.store.read().meta.pending;assert(pending);same(pending.snapshot,seed);
app=d.open();e=engine(app);same(app.store.read().meta.pending,pending);
assert.equal((await e.sync()).code,'synced');assert.equal(commits,1);assert.equal(posts,2);assert.equal(app.store.read().meta.revision,1);same(current.snapshot,seed);assertPrefs(app);assertSource();
pass('lost response, reopen and retry confirm one revision, preserve every game and preference');
assert.equal((await e.sync()).code,'synced');assert.equal(posts,2);
pass('repeated save of identical season creates no duplicate revision');
const next=clone(seed);next.game.events.push({p:12,q:'Q1',type:'3M',points:3});
app.previewStorage.setItem('th-game',JSON.stringify(next.game));online=false;
assert.equal((await e.sync()).code,'offline');assert.equal(posts,2);same(app.store.read().local,next);
online=true;assert.equal((await e.sync()).code,'synced');assert.equal(current.revision,2);same(current.snapshot,next);assertPrefs(app);assertSource();
pass('offline score survives; reconnection syncs once, preserving history and preferences');
const b=device(),second=b.open();let e2=engine(second);
assert.equal((await e2.restore()).code,'cancelled');assert.equal(b.writes(),0);
assert.equal((await e2.restore({confirmed:true})).code,'restored');same(second.store.read().local,next);
assert.equal(second.store.read().backups.length,1);
pass('independent empty device restores exact season only after explicit confirmation');
// Two devices edit independently, then conflict; neither overwrites the newer remote.
const remote=clone(next);remote.game.events.push({p:4,q:'Q1',type:'REB',points:0});
second.previewStorage.setItem('th-game',JSON.stringify(remote.game));assert.equal((await e2.sync()).code,'synced');assert.equal(current.revision,3);
const local=clone(next);local.game.events.push({p:23,q:'Q1',type:'AST',points:0});
app.previewStorage.setItem('th-game',JSON.stringify(local.game));assert.equal((await e.sync()).code,'conflict');same(current.snapshot,remote);same(app.store.read().local,local);
pass('concurrent device edits trigger conflict with both versions preserved');
assert.equal((await e.restore({confirmed:true})).code,'pending-confirmation-required');same(app.store.read().local,local);
const before=app.raw100();d.fail();assert.equal((await e.restore({confirmed:true,discardPending:true})).code,'unavailable');same(app.store.read().local,local);
assert.equal((await e.restore({confirmed:true,discardPending:true})).code,'restored');same(app.store.read().local,remote);
const recovery=JSON.parse(app.previewStorage.getItem('th-recovery-v1'));same(recovery.raw,before);same(app.store.read().backups.at(-1).local,local);assertPrefs(app);assertSource();
pass('restore requires pending-discard confirmation; quota failure atomic; successful restore retains prior local copy');
app=d.open();e=engine(app);same(app.store.read().backups.at(-1).local,local);
uid='another-fixture';const calls=posts+reads;assert.equal((await e.sync()).code,'owner-mismatch');assert.equal((await e.restore({confirmed:true})).code,'owner-mismatch');assert.equal(posts+reads,calls);uid='fixture-owner';
pass('checkpoint persists on reopening; mismatched owner performs no transport request');
const dup=clone(seed);dup.history.push(clone(dup.history[0]));assert(!fixture.validSeasonSnapshot(dup));
const unrelated=clone(seed);unrelated.roster[0][1]='Not the fixed demo name';assert(!fixture.validSeasonSnapshot(unrelated));
const busy=device({[key]:JSON.stringify(legacyRaw)}).open();assert.equal((await engine(busy).restore({confirmed:true})).code,'local-data-present');same(busy.store.read().local,seed);
assert.throws(()=>busy.store.stageSeed(busy.store.read().version,seed));
pass('duplicate game IDs, unapproved rosters and replacement of unlinked nonempty local season refused');
console.log('PASS '+count+' integrated migration/recovery groups; legacy source untouched; transport simulated.');
