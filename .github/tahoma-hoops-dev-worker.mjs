const PROJECT = "tahoma-hoops-dev";
const API_KEY = "AIzaSyACJPxE86S0z7ReCU3j8y99i24AIC3MBvk";
const ORIGIN = "https://malockmo.github.io";
const LOOKUP = "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + API_KEY;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": ORIGIN,
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Origin"
    }
  });
}

async function identity(request) {
  const token = /^Bearer ([A-Za-z0-9._-]{1,8192})$/.exec(request.headers.get("Authorization") || "")?.[1];
  if (!token) return null;
  let claims;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    claims = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.aud !== PROJECT || claims.iss !== "https://securetoken.google.com/" + PROJECT ||
        typeof claims.sub !== "string" || !claims.sub ||
        !Number.isFinite(claims.exp) || claims.exp <= Date.now()/1000) return null;
  } catch { return null; }
  // Claims above are untrusted filters. Google validates the actual ID token.
  let res;
  try {
    res = await fetch(LOOKUP, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({idToken:token}),
    redirect: "manual"
    });
  } catch {
    console.warn("AUTH_DIAG: lookup network failure");
    throw new Error("Authentication unavailable");
  }
  console.log("AUTH_DIAG: Google lookup HTTP " + res.status);
  if (!res.ok) {
    // Only log known provider error identifiers; never log tokens, raw bodies or emails.
    let code = "UNCLASSIFIED";
    try {
      const message = (await res.json()).error?.message;
      const known = ["INVALID_ID_TOKEN","TOKEN_EXPIRED","USER_DISABLED","USER_NOT_FOUND",
        "INVALID_API_KEY","API_KEY_INVALID","API_KEY_SERVICE_BLOCKED","API_KEY_HTTP_REFERRER_BLOCKED",
        "PERMISSION_DENIED","PROJECT_NOT_FOUND","QUOTA_EXCEEDED","TOO_MANY_ATTEMPTS_TRY_LATER"];
      if (typeof message === "string") {
        const first = message.split(/[:\s]/)[0];
        if (known.includes(first)) code = first;
      }
    } catch {}
    console.warn("AUTH_DIAG: Google lookup error " + code);
    if (res.status === 400 || res.status === 401 || res.status === 403) return null;
    throw new Error("Authentication unavailable");
  }
  let data;
  try { data = await res.json(); }
  catch { console.warn("AUTH_DIAG: Google response was not JSON"); throw new Error("Authentication unavailable"); }
  const user = data.users?.length === 1 ? data.users[0] : null;
  if (!user || user.disabled || user.localId !== claims.sub) {
    console.warn("AUTH_DIAG: provider account did not match token");
    return null;
  }
  console.log("AUTH_DIAG: provider identity accepted");
  return {uid: user.localId, verified: user.emailVerified === true};
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (origin && origin !== ORIGIN) return json({error:"Origin not allowed"},403);
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:json({}).headers});
    const path = new URL(request.url).pathname;
    if (request.method !== "GET" && !(path === "/test-record" && request.method === "POST")) {
      return json({error:"Method not allowed"},405);
    }
    try {
      if (path === "/health" || path === "/") {
        const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('accounts','teams','memberships','seasons','players','season_roster','games','personal_records')").first();
        const ok = row?.n === 8;
        return json({service:"Tahoma Hoops development API",database:ok?"connected":"setup incomplete",tables:row?.n??0},ok?200:503);
      }
      if (path === "/me") {
        const user = await identity(request);
        if (!user) return json({error:"Authentication required"},401);
        return json({authenticated:true, emailVerified:user.verified});
      }
      if (path === "/test-record") {
        const user = await identity(request);
        if (!user) return json({error:"Authentication required"},401);
        if (!user.verified) return json({error:"Verified email required"},403);
        if (new URL(request.url).searchParams.get("migration") === "1") {
          const migrationId = "dev:synthetic-migration:v1";
          let digest = null;
          if (request.method === "POST") {
            const reader = request.body?.getReader();
            if (!reader) return json({error:"Sample required"},400);
            const chunks = [];
            let size = 0;
            while (true) {
              const {done,value} = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > 8192) { await reader.cancel(); return json({error:"Sample too large"},413); }
              chunks.push(value);
            }
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
            digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
            if (!["88b550f5a6241369a628e0d7e145c3e266004320a31476be7aec8b81234ea364","02b038c90265149954739d9720c13b49e689b547287bc7182ab5cbb666a9ac4a"].includes(digest)) {
              return json({error:"Only fictional test backups accepted"},400);
            }
            const payload = JSON.stringify({kind:"synthetic-migration",marker:crypto.randomUUID(),digest,backup:JSON.parse(new TextDecoder().decode(bytes))});
            await env.DB.batch([
              env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
              env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,payload) VALUES (?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,migrationId,payload)
            ]);
          }
          const row = await env.DB.prepare("SELECT revision,payload,updated_at FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,migrationId).first();
          if (!row) return json({error:"No migration sample saved"},404);
          const saved = JSON.parse(row.payload);
          if (digest && digest !== saved.digest) return json({error:"Different backup already saved; unchanged"},409);
          return json({sample:saved,revision:row.revision,savedAt:row.updated_at});
        }
        if (new URL(request.url).searchParams.get("sync") === "1") {
          const prefix = "dev:synthetic-sync:v1:";
          const latest = async () => (await env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id LIKE 'dev:synthetic-sync:v1:%' AND deleted=0 ORDER BY revision DESC LIMIT 2").bind(user.uid).all()).results.map(r=>({revision:r.revision,...JSON.parse(r.payload)}));
          if (request.method === "GET") {
            const rows = await latest();
            return json({current:rows[0]||{revision:0,points:0},previous:rows[1]||null});
          }
          const reader = request.body?.getReader();
          if (!reader) return json({error:"Missing operation"},400);
          const decoder = new TextDecoder();
          let raw="", size=0;
          while (true) {
            const {done,value}=await reader.read();
            if (done) break;
            size+=value.byteLength;
            if(size>512){await reader.cancel();return json({error:"Too large"},413);}
            raw+=decoder.decode(value,{stream:true});
          }
          raw+=decoder.decode();
          let op;
          try{op=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
          if (!op || Object.keys(op).sort().join(",")!=="expected,operation" ||
              !Number.isInteger(op.expected)||op.expected<0||op.expected>=100 ||
              typeof op.operation!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(op.operation))
            return json({error:"Invalid synthetic operation"},400);
          const revision=op.expected+1;
          const key=prefix+revision;
          const getTarget=()=>env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,key).first();
          let row=await getTarget();
          if (!row) {
            const rows=await latest();
            if ((rows[0]?.revision||0)!==op.expected) return json({error:"Stale revision"},409);
            const payload=JSON.stringify({kind:"synthetic-sync",operation:op.operation,marker:crypto.randomUUID(),points:revision});
            await env.DB.batch([
              env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
              env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,revision,payload) VALUES (?,?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,key,revision,payload)
            ]);
            row=await getTarget();
          }
          if (!row) return json({error:"Save unavailable"},503);
          const saved=JSON.parse(row.payload);
          if(saved.operation!==op.operation) return json({error:"Stale revision"},409);
          return json({committed:{revision:row.revision,...saved},current:(await latest())[0]});
        }
        if (new URL(request.url).searchParams.get("appsync") === "1") {
          function validDemoSnapshot(s) {
            const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
            const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
            const num=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
            const qs=["Q1","Q2","Q3","Q4","OT"];
            const pts={"2M":2,"3M":3,"1M":1,"2X":0,"3X":0,"1X":0,REB:0,AST:0,STL:0,BLK:0,TO:0,PF:0};
            if(!keys(s,["roster","game","history"])||!Array.isArray(s.history)||s.history.length>50||
               JSON.stringify(s.roster)!==JSON.stringify([[4,"Demo Alex"],[12,"Demo Jordan"],[23,"Demo Taylor"]]))return false;
            const ids=new Set();
            return [s.game,...s.history].every((g,i)=>{
              if(!keys(g,["id","opp","date","q","events","notes","mode","focus","active","finalUs","finalThem","scoreUnknown","resultOnly","excludeResult"])||
                 !num(g.id,Number.MAX_SAFE_INTEGER)||ids.has(g.id)||!["","Opponent","Demo Opponent","Demo Team"].includes(g.opp)||
                 typeof g.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(g.date)||g.notes!==""||
                 !qs.includes(g.q)||!["team","solo"].includes(g.mode)||![null,4,12,23].includes(g.focus)||
                 !Array.isArray(g.events)||g.events.length>1000||
                 ["active","scoreUnknown","resultOnly","excludeResult"].some(k=>k in g&&typeof g[k]!=="boolean")||
                 ((("finalUs" in g)||("finalThem" in g))&&(!num(g.finalUs,999)||!num(g.finalThem,999)))||
                 (i>0&&g.active===true))return false;
              ids.add(g.id);
              return g.events.every(e=>keys(e,["type","points","p","q"])&&
                (g.mode==="solo"?e.q===null&&e.p===g.focus&&e.type!=="opp":qs.includes(e.q))&&
                (e.type==="opp"?e.p===null&&[1,2,3].includes(e.points):[4,12,23].includes(e.p)&&Object.hasOwn(pts,e.type)&&e.points===pts[e.type]));
            });
          }
          const prefix = "dev:integrated-app:v1:";
          const latest = async () => (await env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id LIKE 'dev:integrated-app:v1:%' AND deleted=0 ORDER BY revision DESC LIMIT 2").bind(user.uid).all()).results.map(r=>({revision:r.revision,...JSON.parse(r.payload)}));
          if (request.method === "GET") {
            const rows=await latest();
            return json({current:rows[0]||null,previous:rows[1]||null});
          }
          const reader=request.body?.getReader();
          if(!reader)return json({error:"Missing snapshot"},400);
          let raw="",size=0;const decoder=new TextDecoder();
          while(true){
            const {done,value}=await reader.read();if(done)break;
            size+=value.byteLength;if(size>65536){await reader.cancel();return json({error:"Snapshot too large"},413);}
            raw+=decoder.decode(value,{stream:true});
          }
          raw+=decoder.decode();let op;
          try{op=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
          if(!op||Object.keys(op).sort().join(",")!=="expected,operation,snapshot"||
             !Number.isInteger(op.expected)||op.expected<0||op.expected>=200||
             typeof op.operation!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(op.operation)||
             !validDemoSnapshot(op.snapshot))return json({error:"Only fictional demo records accepted"},400);
          const revision=op.expected+1,key=prefix+revision;
          const target=()=>env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,key).first();
          let row=await target();
          if(!row){
            if(((await latest())[0]?.revision||0)!==op.expected)return json({error:"Cloud revision changed"},409);
            const payload=JSON.stringify({operation:op.operation,snapshot:op.snapshot});
            await env.DB.batch([
              env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
              env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,revision,payload) VALUES (?,?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,key,revision,payload)
            ]);
            row=await target();
          }
          if(!row)return json({error:"Save unavailable"},503);
          const saved=JSON.parse(row.payload);
          if(saved.operation!==op.operation||JSON.stringify(saved.snapshot)!==JSON.stringify(op.snapshot))return json({error:"Cloud revision changed"},409);
          return json({committed:{revision:row.revision,...saved},current:(await latest())[0]});
        }
        // Phase 8: immutable, account-scoped, exact fictional season only.
        if (new URL(request.url).searchParams.get("seasonmigration") === "1") {
          const key="dev:fictional-season-migration:v1";
          const allowedDigest="f278a4d9cee7a1b309e001625da2c1790b3385d87e90555b0cb7b57ea1d046fd";
          const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
          let submitted=null;
          if(request.method==="POST"){
            const reader=request.body?.getReader();
            if(!reader)return json({error:"Missing fictional season"},400);
            const parts=[];let length=0;
            while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>16384){await reader.cancel();return json({error:"Season too large"},413)}parts.push(value)}
            const bytes=new Uint8Array(length);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.byteLength}
            if(await sha(bytes)!==allowedDigest)return json({error:"Only the exact fictional season is accepted"},400);
            const source=new TextDecoder().decode(bytes);
            const payload=JSON.stringify({kind:"fictional-season-migration",digest:allowedDigest,raw:source,marker:crypto.randomUUID()});
            await env.DB.batch([
              env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
              env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,payload) VALUES (?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,key,payload)
            ]);
            submitted=source;
          }
          const row=await env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,key).first();
          if(!row)return json({error:"No fictional season uploaded yet"},404);
          const saved=JSON.parse(row.payload);
          if(saved.kind!=="fictional-season-migration"||saved.digest!==allowedDigest||typeof saved.raw!=="string"||await sha(new TextEncoder().encode(saved.raw))!==allowedDigest||submitted!==null&&submitted!==saved.raw)return json({error:"Stored copy differs; unchanged"},409);
          return json({revision:row.revision,sample:saved});
        }

const seasonCanon=x=>Array.isArray(x)?x.map(seasonCanon):x!==null&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,seasonCanon(x[k])])):x;
const seasonSame=(a,b)=>JSON.stringify(seasonCanon(a))===JSON.stringify(seasonCanon(b));
const seasonSchedule={"games":[{"date":"2026-12-19","opponent":"Demo Bears","start":"2026-12-19T18:00:00Z","status":"CONFIRMED","uid":"demo-game-2","venue":"Demo Gym"},{"date":"2026-12-23","opponent":"Demo Tigers","start":"2026-12-23T18:00:00Z","status":"CONFIRMED","uid":"demo-game-7","venue":"Demo Gym"}],"updatedAt":"2026-12-20T00:00:00Z"};
function seasonFromRaw(r){return seasonCanon({roster:JSON.parse(r["th-roster"]),game:JSON.parse(r["th-game"]),history:JSON.parse(r["th-history"]),schedule:JSON.parse(r["th-schedule-cache"])});}
function validSeasonSnapshot(s) {
  const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
  const num=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  const qs=["Q1","Q2","Q3","Q4","OT"];
  const pts={"2M":2,"3M":3,"1M":1,"2X":0,"3X":0,"1X":0,REB:0,AST:0,STL:0,BLK:0,TO:0,PF:0};
  if(!keys(s,["roster","game","history","schedule"])||seasonSame(s.schedule,seasonSchedule)===false||!Array.isArray(s.history)||s.history.length>50||
     JSON.stringify(s.roster)!==JSON.stringify([[4,"Demo Alex"],[12,"Demo Jordan"],[23,"Demo Taylor"]]))return false;
  const ids=new Set();
  return [s.game,...s.history].every((g,i)=>{
    if(!keys(g,["id","opp","date","q","events","notes","mode","focus","active","finalUs","finalThem","scoreUnknown","resultOnly","excludeResult","scheduleUid"])||
       !num(g.id,Number.MAX_SAFE_INTEGER)||ids.has(g.id)||!["","Opponent","Demo Opponent","Demo Team","Demo Hawks","Demo Bears","Demo Eagles","Demo Foxes","Demo Owls","Demo Tigers"].includes(g.opp)||
       typeof g.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(g.date)||!["","Fictional test record"].includes(g.notes)||("scheduleUid" in g&&![null,"","demo-game-2","demo-game-7"].includes(g.scheduleUid))||
       !qs.includes(g.q)||!["team","solo"].includes(g.mode)||![null,4,12,23].includes(g.focus)||
       !Array.isArray(g.events)||g.events.length>1000||
       ["active","scoreUnknown","resultOnly","excludeResult"].some(k=>k in g&&typeof g[k]!=="boolean")||
       ((("finalUs" in g)||("finalThem" in g))&&(!num(g.finalUs,999)||!num(g.finalThem,999)))||
       (i>0&&g.active===true))return false;
    ids.add(g.id);
    return g.events.every(e=>keys(e,["type","points","p","q"])&&
      (g.mode==="solo"?e.q===null&&e.p===g.focus&&e.type!=="opp":qs.includes(e.q))&&
      (e.type==="opp"?e.p===null&&[1,2,3].includes(e.points):[4,12,23].includes(e.p)&&Object.hasOwn(pts,e.type)&&e.points===pts[e.type]));
  });
}

        if (new URL(request.url).searchParams.get("seasonlive") === "1") {
          const prefix = "dev:season-live:v1:";
          const latest = async () => (await env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id LIKE 'dev:season-live:v1:%' AND deleted=0 ORDER BY revision DESC LIMIT 2").bind(user.uid).all()).results.map(r=>({revision:r.revision,...JSON.parse(r.payload)}));
          if (request.method === "GET") {
            const rows=await latest();
            return json({current:rows[0]||null,previous:rows[1]||null});
          }
          const reader=request.body?.getReader();
          if(!reader)return json({error:"Missing snapshot"},400);
          let raw="",size=0;const decoder=new TextDecoder();
          while(true){
            const {done,value}=await reader.read();if(done)break;
            size+=value.byteLength;if(size>65536){await reader.cancel();return json({error:"Snapshot too large"},413);}
            raw+=decoder.decode(value,{stream:true});
          }
          raw+=decoder.decode();let op;
          try{op=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
          if(!op||Object.keys(op).sort().join(",")!=="expected,operation,snapshot"||
             !Number.isInteger(op.expected)||op.expected<0||op.expected>=200||
             typeof op.operation!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(op.operation)||
             !validSeasonSnapshot(op.snapshot))return json({error:"Only fictional demo records accepted"},400);
          if(op.expected===0){
            const seed=await env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,"dev:fictional-season-migration:v1").first();
            if(!seed)return json({error:"Upload the Phase 8 season first"},409);
            const saved=JSON.parse(seed.payload);
            const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(saved.raw))),b=>b.toString(16).padStart(2,"0")).join("");
            if(saved.kind!=="fictional-season-migration"||saved.digest!=="f278a4d9cee7a1b309e001625da2c1790b3385d87e90555b0cb7b57ea1d046fd"||hash!==saved.digest||!seasonSame(seasonFromRaw(JSON.parse(saved.raw)),op.snapshot))return json({error:"Initial copy must match the verified Phase 8 season"},400);
          }
          const revision=op.expected+1,key=prefix+revision;
          const target=()=>env.DB.prepare("SELECT revision,payload FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,key).first();
          let row=await target();
          if(!row){
            if(((await latest())[0]?.revision||0)!==op.expected)return json({error:"Cloud revision changed"},409);
            const payload=JSON.stringify({operation:op.operation,snapshot:op.snapshot});
            await env.DB.batch([
              env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
              env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,revision,payload) VALUES (?,?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,key,revision,payload)
            ]);
            row=await target();
          }
          if(!row)return json({error:"Save unavailable"},503);
          const saved=JSON.parse(row.payload);
          if(saved.operation!==op.operation||!seasonSame(saved.snapshot,op.snapshot))return json({error:"Cloud revision changed"},409);
          return json({committed:{revision:row.revision,...saved},current:(await latest())[0]});
        }

        const id = "dev:synthetic-record:v1";
        // Only a server-generated sample is accepted; never store caller-provided data.
        if (request.method === "POST") {
          if (Number(request.headers.get("Content-Length") || 0) > 0) return json({error:"No request body allowed"},400);
          const payload = JSON.stringify({
            kind:"synthetic-test", marker:crypto.randomUUID(), points:12, rebounds:4, assists:3
          });
          await env.DB.batch([
            env.DB.prepare("INSERT INTO accounts(uid) VALUES (?) ON CONFLICT(uid) DO NOTHING").bind(user.uid),
            env.DB.prepare("INSERT INTO personal_records(owner_uid,client_id,payload) VALUES (?,?,?) ON CONFLICT(owner_uid,client_id) DO NOTHING").bind(user.uid,id,payload)
          ]);
        }
        const row = await env.DB.prepare("SELECT revision,payload,updated_at FROM personal_records WHERE owner_uid=? AND client_id=? AND deleted=0").bind(user.uid,id).first();
        if (!row) return json({error:"No sample saved"},404);
        return json({sample:JSON.parse(row.payload),revision:row.revision,savedAt:row.updated_at});
      }
      return json({error:"Not found"},404);
    } catch {
      console.warn("AUTH_DIAG: request failed at " + (path === "/me" ? "identity" : "health"));
      return json({error:"Service temporarily unavailable"},503);
    }
  }
};
