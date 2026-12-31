// Tahoma Hoops DEV 12C.11 — pure sync state machine. No network or browser storage here.
// Adapters MUST enforce server authentication, per-owner routing, fictional snapshot validation,
// and atomic compare-and-swap of {version, local, meta, backups}. Never attach to production.
const clone=v=>JSON.parse(JSON.stringify(v));
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const same=(a,b)=>canonical(a)===canonical(b);
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
const fail=code=>({code});
const validSession=s=>!!s&&s.scope==='fictional-dev'&&s.verified===true&&s.enrolled===true&&s.activeTeam===true&&typeof s.uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s.uid)&&Number.isSafeInteger(s.epoch);
export function createSyncEngine({session,online,store,transport,validSnapshot,isEmpty,operation=()=>crypto.randomUUID(),maxBytes=65536,maxRevision=200,maxBackups=10}){
 let busy=false;
 const snapshotOK=x=>x!==null&&typeof x==='object'&&validSnapshot(x)&&bytes(x)<=maxBytes;
 const opOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(x);
 const recordOK=r=>!!r&&Number.isInteger(r.revision)&&r.revision>=1&&r.revision<=maxRevision&&opOK(r.operation)&&snapshotOK(r.snapshot);
 function metaOK(m){return !!m&&typeof m.owner==='string'&&Number.isInteger(m.revision)&&m.revision>=0&&m.revision<=maxRevision&&(m.revision===0?m.base===null:snapshotOK(m.base))&&typeof m.conflict==='boolean'&&(m.pending===null||(!!m.pending&&m.pending.expected===m.revision&&opOK(m.pending.operation)&&snapshotOK(m.pending.snapshot)&&bytes(m.pending)<=maxBytes));}
 const read=()=>{const x=store.read();if(!x||!Number.isSafeInteger(x.version)||!Array.isArray(x.backups)||!snapshotOK(x.local)||(x.meta!==null&&!metaOK(x.meta)))throw Error('invalid-storage');return clone(x)};
 const save=(prior,next)=>store.commit(prior.version,clone(next))===true;
 function fresh(s){const a=session();return validSession(a)&&a.uid===s.uid&&a.epoch===s.epoch&&online()===true;}
 function current(r){if(!r||!Object.hasOwn(r,'current')||(r.current!==null&&!recordOK(r.current)))throw Error('invalid-response');return r.current;}
 async function guarded(fn){if(busy)return fail('busy');const s=session();if(!validSession(s))return fail('not-authorized');if(!online())return fail('offline');busy=true;try{return await fn(clone(s))}catch(e){return fail(e?.message==='invalid-storage'?'invalid-storage':e?.message==='invalid-response'?'invalid-response':'unavailable')}finally{busy=false}}
 function conflict(s,previous){if(!fresh(s))return fail('session-changed');const now=read();if(!same(now.meta,previous))return fail('storage-changed');return save(now,{...now,meta:{...now.meta,conflict:true}})?fail('conflict'):fail('storage-changed');}
 async function sync({start=false}={}){return guarded(async s=>{
  let x=read(),m=x.meta;
  if(m&&m.owner!==s.uid)return fail('owner-mismatch');
  if(m?.conflict)return fail('conflict');
  if(m===null){
   if(!start)return fail('not-enabled');
   const remote=current(await transport.get(s.uid));if(!fresh(s))return fail('session-changed');
   if(remote!==null)return fail('restore-required');
   const now=read();if(now.version!==x.version||now.meta!==null||!same(now.local,x.local))return fail('storage-changed');
   m={owner:s.uid,revision:0,base:null,pending:null,conflict:false};x=now;
  }
  if(!m.pending&&m.revision>0&&same(x.local,m.base)){
   const remote=current(await transport.get(s.uid));if(!fresh(s))return fail('session-changed');
   if(!remote||remote.revision!==m.revision||!same(remote.snapshot,m.base))return conflict(s,m);
   const now=read();if(!same(now.meta,m))return fail('storage-changed');return {code:same(now.local,m.base)?'synced':'local-changes',revision:m.revision};
  }
  if(!m.pending){
   if(m.revision>=maxRevision)return fail('revision-limit');
   const pending={expected:m.revision,operation:operation(),snapshot:clone(x.local)};
   if(!opOK(pending.operation)||bytes(pending)>maxBytes)return fail('invalid-payload');
   const next={...m,pending};if(!fresh(s))return fail('session-changed');
   if(!save(x,{...x,meta:next}))return fail('storage-changed');
   m=next;
  }
  if(!fresh(s))return fail('session-changed');
  const staged=read();if(!same(staged.meta,m))return fail('storage-changed');
  let reply;try{reply=await transport.post(s.uid,clone(m.pending));}catch(e){if(!fresh(s))return fail('session-changed');if(e?.status===409)return conflict(s,m);return fail(e?.status===401||e?.status===403?'not-authorized':e?.status===400||e?.status===413?'rejected':'retry-pending');}
  if(!fresh(s))return fail('session-changed');
  const c=reply?.committed,r=current(reply);if(!recordOK(c)||!r||c.operation!==m.pending.operation||c.revision!==m.pending.expected+1||!same(c.snapshot,m.pending.snapshot)||r.revision<c.revision||(r.revision===c.revision&&!same(r,c)))return fail('invalid-response');
  const now=read();if(!same(now.meta,m))return fail('storage-changed');
  const next={owner:s.uid,revision:c.revision,base:clone(c.snapshot),pending:null,conflict:r.revision!==c.revision};
  if(!save(now,{...now,meta:next}))return fail('storage-changed');
  return {code:next.conflict?'conflict':same(now.local,next.base)?'synced':'local-changes',revision:next.revision};
 });}
 async function restore({confirmed=false,discardPending=false}={}){return guarded(async s=>{
  if(!confirmed)return fail('cancelled');const x=read();
  if(x.meta&&x.meta.owner!==s.uid)return fail('owner-mismatch');
  if(!x.meta&&!isEmpty(x.local))return fail('local-data-present');
  if(x.meta?.pending&&!discardPending)return fail('pending-confirmation-required');
  if(x.backups.length>=maxBackups)return fail('backup-limit');
  const r=current(await transport.get(s.uid));if(!fresh(s))return fail('session-changed');if(!r)return fail('no-copy');
  const now=read();if(now.version!==x.version||!same(now.local,x.local)||!same(now.meta,x.meta))return fail('storage-changed');
  const backup={owner:s.uid,local:clone(now.local),meta:clone(now.meta),beforeRevision:r.revision};
  const next={owner:s.uid,revision:r.revision,base:clone(r.snapshot),pending:null,conflict:false};
  if(!save(now,{...now,local:clone(r.snapshot),meta:next,backups:[...now.backups,backup]}))return fail('storage-changed');
  return {code:'restored',revision:r.revision};
 });}
 return Object.freeze({sync,restore});
}
