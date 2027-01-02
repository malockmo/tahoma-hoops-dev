// STAGED owner-only production candidate. No default Worker export or deployment.
// The existing identity-only Worker must explicitly route requests to this module.
// Do not enable until production authorization, migration and privacy gates pass.
const PROJECT='tahoma-hoops-prod', ORIGIN='https://malockmo.github.io';
const PATH='/v1/private-season', PREFIX='prod:private-season:v1:', SCOPE='private-season-v1';
export const MAX_BYTES=192*1024, MAX_REVISION=200;
const MAX_BODY=MAX_BYTES+512, enc=new TextEncoder();
const own=(o,k)=>Object.hasOwn(o,k), obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,allowed,required=[])=>obj(o)&&Object.keys(o).every(k=>allowed.includes(k))&&required.every(k=>own(o,k));
const integer=x=>Number.isSafeInteger(x)&&x>=0, string=(x,n)=>typeof x==='string'&&x.length<=n;
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const uidOK=x=>typeof x==='string'&&x.length>=1&&x.length<=128&&!/[\u0000-\u001f\u007f]/.test(x);
const periods=['Q1','Q2','Q3','Q4','OT'];
const pts={'2M':2,'2X':0,'3M':3,'3X':0,'1M':1,'1X':0,REB:0,AST:0,STL:0,BLK:0,TO:0,PF:0};
const gameKeys=['id','opp','date','q','events','notes','mode','focus','active','finalUs','finalThem','resultOnly','excludeResult','scoreUnknown','scheduleUid'];
const canonical=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
const same=(a,b)=>canonical(a)===canonical(b);
function dateOK(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const d=new Date(x+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x;}
// A private season preserves v1.1 scoring data; no device preferences, cache,
// photos, account identifiers, birthdates, contacts or team publication fields.
// Free-text names/notes remain potentially sensitive: real upload is separately gated.
export function validPrivateSeason(s){
 if(!keys(s,['roster','game','history'],['roster','game','history'])||!Array.isArray(s.roster)||s.roster.length>100||!Array.isArray(s.history)||s.history.length>500)return false;
 const roster=new Set();for(const r of s.roster){if(!Array.isArray(r)||r.length!==2||!integer(r[0])||r[0]>99||!string(r[1],40)||!r[1].trim()||roster.has(r[0]))return false;roster.add(r[0]);}
 const ids=new Set();let plays=0;
 for(const [i,g] of [s.game,...s.history].entries()){
  if(!keys(g,gameKeys,['id','opp','date','q','events'])||!integer(g.id)||g.id===0||ids.has(g.id)||!string(g.opp,160)||!dateOK(g.date)||!periods.includes(g.q)||!Array.isArray(g.events))return false;ids.add(g.id);
  if(own(g,'notes')&&!string(g.notes,4000))return false;
  if(own(g,'mode')&&!['team','solo'].includes(g.mode))return false;const solo=g.mode==='solo';
  if(own(g,'focus')&&g.focus!==null&&!roster.has(g.focus)||solo&&g.focus!==null&&!roster.has(g.focus))return false;
  for(const k of ['active','resultOnly','excludeResult','scoreUnknown'])if(own(g,k)&&typeof g[k]!=='boolean')return false;
  if(i>0&&g.active===true)return false;
  if((own(g,'finalUs')||own(g,'finalThem'))&&(!integer(g.finalUs)||!integer(g.finalThem)))return false;
  if(own(g,'scheduleUid')&&!string(g.scheduleUid,512))return false;
  if(g.resultOnly&&(solo||g.events.length||!integer(g.finalUs)||!integer(g.finalThem)||g.active===true))return false;
  if((plays+=g.events.length)>15000)return false;
  for(const e of g.events){if(!keys(e,['p','q','type','points'],['p','q','type','points'])||!(periods.includes(e.q)||solo&&e.q===null))return false;
   if(e.type==='opp'){if(solo||e.p!==null||![1,2,3].includes(e.points))return false;}
   else if(typeof e.type!=='string'||!own(pts,e.type)||e.points!==pts[e.type]||!roster.has(e.p)||solo&&e.p!==g.focus)return false;
  }
 }
 return enc.encode(JSON.stringify(s)).length<=MAX_BYTES;
}
function headers(origin){const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'};if(origin===ORIGIN)h['Access-Control-Allow-Origin']=ORIGIN;return h;}
function response(origin,status,body){return new Response(status===204?null:JSON.stringify(body),{status,headers:headers(origin)});}
function decode(part){const raw=atob(part.replace(/-/g,'+').replace(/_/g,'/'));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));}
// Local claim checks are not authentication. The Google identity service validates
// the original signed, unexpired token; the returned verified account must match.
// Never log credentials, response payloads, or identifiers.
export async function verifyProductionIdentity(request,env,fetcher=fetch,now=Math.floor(Date.now()/1000)){
 const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('Authorization')||'')?.[1];
 if(!token||token.length>8192)return null;
 let c,h;try{const parts=token.split('.');h=decode(parts[0]);c=decode(parts[1]);}catch{return null;}
 if(!obj(h)||h.alg!=='RS256'||!string(h.kid,256)||!h.kid||!obj(c)||c.aud!==PROJECT||c.iss!=='https://securetoken.google.com/'+PROJECT||!uidOK(c.sub)||c.email_verified!==true||!integer(c.exp)||c.exp<=now||!integer(c.iat)||c.iat>now+60||!integer(c.auth_time)||c.auth_time>now+60)return null;
 if(typeof env.FIREBASE_API_KEY!=='string'||!env.FIREBASE_API_KEY)throw Error('identity-unavailable');
 const r=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(8000)});
 if(r.status===400||r.status===401||r.status===403)return null;if(!r.ok)throw Error('identity-unavailable');
 const body=await r.json(),u=body?.users?.[0];
 if(!Array.isArray(body?.users)||body.users.length!==1||u?.localId!==c.sub||u.emailVerified!==true||u.disabled===true)return null;
 if(own(u,'validSince')&&(!/^\d+$/.test(String(u.validSince))||!integer(Number(u.validSince))||c.auth_time<Number(u.validSince)))return null;
 return c.sub;
}
async function readBody(request){
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')||''))return {status:415};
 const contentLength=request.headers.get('Content-Length');if(contentLength&&(!/^\d+$/.test(contentLength)||Number(contentLength)>MAX_BODY))return {status:413};
 const reader=request.body?.getReader();if(!reader)return {status:400};let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();return {status:413};}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}const operation=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!keys(operation,['expected','operation','snapshot'],['expected','operation','snapshot'])||!integer(operation.expected)||operation.expected>=MAX_REVISION||!uuid(operation.operation)||!validPrivateSeason(operation.snapshot))return {status:400};return {operation};
 }catch{return {status:400};}
}
const markerSQL="SELECT environment,schema_version FROM app_environment WHERE id=1";
const gateSQL="SELECT 1 AS allowed FROM prod_private_pilot p JOIN accounts a ON a.uid=p.owner_uid WHERE p.owner_uid=? AND p.active=1 AND p.scope_version='private-season-v1'";
const namespace=PREFIX+'*';
const latestSQL="SELECT client_id,revision,payload,deleted FROM personal_records WHERE owner_uid=? AND client_id GLOB ? AND EXISTS ("+gateSQL+") ORDER BY revision DESC LIMIT 1";
const getSQL="SELECT client_id,revision,payload,deleted FROM personal_records WHERE owner_uid=? AND client_id=? AND EXISTS ("+gateSQL+")";
// Single SQLite statement gates the write and compares revision atomically; the
// primary key resolves simultaneous writes. Tombstoned rows aren't skipped.
const insertSQL=`INSERT INTO personal_records(owner_uid,client_id,revision,payload)
 SELECT ?,?,?,? WHERE EXISTS (${gateSQL})
 AND EXISTS (SELECT 1 FROM app_environment WHERE id=1 AND environment='production' AND schema_version=1)
 AND COALESCE((SELECT MAX(revision) FROM personal_records WHERE owner_uid=? AND client_id GLOB ?),0)=?
 AND NOT EXISTS (SELECT 1 FROM personal_records WHERE owner_uid=? AND client_id GLOB ? AND (deleted<>0 OR json_extract(payload,'$.operation')=?))
 ON CONFLICT(owner_uid,client_id) DO NOTHING`;
function unpack(row){if(!row)return null;if(row.deleted!==0||!integer(row.revision)||row.revision<1||row.revision>MAX_REVISION||row.client_id!==PREFIX+row.revision)throw Error('cloud-integrity');let p;try{p=JSON.parse(row.payload);}catch{throw Error('cloud-integrity');}if(!keys(p,['operation','snapshot'],['operation','snapshot'])||!uuid(p.operation)||!validPrivateSeason(p.snapshot))throw Error('cloud-integrity');return {revision:row.revision,operation:p.operation,snapshot:p.snapshot};}
// Call only from the production Worker after the exact-path match. An unknown
// route returns null for delegation to the existing identity-only Worker.
export function createPrivatePilotHandler({fetcher=fetch}={}){
 return async function handle(request,env){
  const url=new URL(request.url);if(url.pathname!==PATH)return null;
  const origin=request.headers.get('Origin'),reply=(s,b)=>response(origin,s,b);
  if(url.search||origin!==ORIGIN)return reply(403,{error:'not-authorized'});
  if(request.method==='OPTIONS')return reply(204,null);
  if(!['GET','POST'].includes(request.method))return reply(405,{error:'method-not-allowed'});
  if(env.PRIVATE_PILOT_ENABLED!=='true')return reply(503,{error:'pilot-disabled'});
  try{
   const uid=await verifyProductionIdentity(request,env,fetcher);if(!uid)return reply(401,{error:'not-authorized'});
   // D1 first-primary session is mandatory, not optional fall-through to a replica.
   if(typeof env.DB?.withSession!=='function')throw Error('database-unavailable');
   const db=env.DB.withSession('first-primary');
   const marker=await db.prepare(markerSQL).first();if(marker?.environment!=='production'||marker.schema_version!==1)throw Error('database-environment');
   const allowed=async()=>!!(await db.prepare(gateSQL).bind(uid).first());
   if(!await allowed())return reply(403,{error:'not-enrolled'});
   const latest=async()=>unpack(await db.prepare(latestSQL).bind(uid,namespace,uid).first());
   const target=async n=>unpack(await db.prepare(getSQL).bind(uid,PREFIX+n,uid).first());
   if(request.method==='GET'){const current=await latest();if(!await allowed())return reply(403,{error:'not-enrolled'});return reply(200,{current});}
   const parsed=await readBody(request);if(!parsed.operation)return reply(parsed.status,{error:'invalid-operation'});
   const op=parsed.operation,n=op.expected+1;
   const prior=await target(n);
   if(!prior){const current=await latest();if((current?.revision??0)!==op.expected)return reply(409,{error:'revision-conflict'});
    const payload=JSON.stringify({operation:op.operation,snapshot:op.snapshot});
    await db.prepare(insertSQL).bind(uid,PREFIX+n,n,payload,uid,uid,namespace,op.expected,uid,namespace,op.operation).run();
   }
   const committed=await target(n),current=await latest();
   if(!await allowed())return reply(403,{error:'not-enrolled'});
   if(!committed||committed.operation!==op.operation||!same(committed.snapshot,op.snapshot)||!current||current.revision<committed.revision)return reply(409,{error:'revision-conflict'});
   return reply(200,{committed,current});
  }catch{return reply(503,{error:'private-cloud-unavailable'});}
 };
}
