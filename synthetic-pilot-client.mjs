// Isolated synthetic rehearsal only. Never import the v1.1 app or access storage.
// The host supplies an in-memory Firebase user token and an explicitly approved endpoint.
const fixtureGame=(id,extra={})=>({id,opp:'Demo Opponent',date:'2027-01-01',q:'Q1',notes:'Fictional note',mode:'team',focus:null,events:[],...extra});
const base={roster:[[4,'Demo Alex'],[12,'Demo Jordan']],game:fixtureGame(41,{active:true,events:[{p:4,q:'Q1',type:'2M',points:2},{p:null,q:'Q1',type:'opp',points:2}]}),history:[fixtureGame(40,{events:[{p:4,q:'Q1',type:'3M',points:3}],finalUs:9,finalThem:7,scheduleUid:'fictional-game'}),fixtureGame(39,{mode:'solo',focus:12,events:[{p:12,q:null,type:'1M',points:1}]}),fixtureGame(38,{resultOnly:true,finalUs:13,finalThem:10})]};
const snapshots=[base,...[{p:12,q:'Q1',type:'3M',points:3},{p:12,q:'Q1',type:'REB',points:0}].map(e=>({...base,game:{...base.game,events:[...base.game.events,e]}}))];
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
const fixtureIndex=s=>snapshots.findIndex(f=>canonical(f)===canonical(s));
const revisionOK=r=>Number.isSafeInteger(r)&&r>=1&&r<=200;
const uidOK=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
function parseCurrent(cur){if(cur===null)return null;if(!cur||!revisionOK(cur.revision)||!uidOK(cur.operation)||fixtureIndex(cur.snapshot)<0)throw Error('Unexpected cloud record; stopped');return clone(cur)}
export function createSyntheticPilot({endpoint,token,fetcher=fetch,makeId=()=>crypto.randomUUID()}){
 const url=new URL(endpoint);if(url.protocol!=='https:'||url.pathname!=='/v1/private-season'||url.search||url.hash||url.username||url.password)throw Error('Invalid pilot endpoint');
 if(typeof token!=='function')throw Error('Token callback required');
 let current=null, pending=null, loaded=false, busy=false, stopped=false;
 async function call(method,body){
  const bearer=await token();if(typeof bearer!=='string'||!bearer)throw Error('Sign in required');
  const opts={method,headers:{Authorization:'Bearer '+bearer,...(body?{'Content-Type':'application/json'}:{})},cache:'no-store',credentials:'omit',redirect:'error',...(body?{body:JSON.stringify(body)}:{})};
  const r=await fetcher(url.href,opts);
  if(!r.ok){if(r.status===409){pending=null;loaded=false;}throw Error('Pilot request stopped ('+r.status+')')}
  return r.json();
 }
 async function exclusive(fn){if(stopped||busy)throw Error('Pilot unavailable');busy=true;try{return await fn()}finally{busy=false}}
 function status(){return {loaded,busy,stopped,revision:current?.revision??0,fixture:current===null?null:fixtureIndex(current.snapshot),retryPending:pending!==null}}
 return {
  status,
  read:()=>exclusive(async()=>{const r=await call('GET');const next=parseCurrent(r.current);if(stopped)throw Error('Pilot stopped');if(current&&(!next||next.revision<current.revision)){stopped=true;throw Error('Cloud revision moved backward')}current=next;loaded=true;return status()}),
  writeFixture:i=>exclusive(async()=>{if(!loaded||pending||!Number.isInteger(i)||i<0||i>=snapshots.length||current?.revision===200)throw Error('Read first; retry pending request or choose a valid fixture');const operation=makeId();if(!uidOK(operation))throw Error('Invalid operation ID');pending={expected:current?.revision??0,operation,snapshot:clone(snapshots[i])};return commit()}),
  retry:()=>exclusive(async()=>{if(!pending)throw Error('Nothing to retry');return commit()}),
  stop(){stopped=true;loaded=false;current=null;pending=null}
 };
 async function commit(){
  const sent=pending;const result=await call('POST',sent);
  const applied=parseCurrent(result.committed),latest=parseCurrent(result.current);
  if(!applied||!latest||applied.operation!==sent.operation||applied.revision!==sent.expected+1||canonical(applied.snapshot)!==canonical(sent.snapshot)||latest.revision<applied.revision){stopped=true;pending=null;throw Error('Unexpected cloud acknowledgement')}
  if(stopped)throw Error('Pilot stopped');current=latest;loaded=true;pending=null;return status()
 }
}
