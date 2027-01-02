import assert from 'node:assert/strict';
import {createSyntheticPilot} from './synthetic-pilot-client.mjs';
let cloud=null,n=0,requests=[],drop=false,conflict=false,writes=0;
const endpoint='https://pilot-api.fixture.invalid/v1/private-season';
const fetcher=async(url,opt)=>{assert.equal(url,endpoint);assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');assert.equal(opt.cache,'no-store');assert.equal(opt.headers.Authorization,'Bearer fictional-session');requests.push(opt.method);
 if(opt.method==='GET')return Response.json({current:cloud});
 const op=JSON.parse(opt.body);assert.equal(Object.keys(op).sort().join(','),'expected,operation,snapshot');assert.equal(op.snapshot.roster[0][1],'Demo Alex');assert.equal(op.snapshot.game.notes,'Fictional note');
 if(conflict)return Response.json({error:'revision-conflict'},{status:409});
 if(cloud?.operation!==op.operation){assert.equal(op.expected,cloud?.revision??0);cloud={revision:op.expected+1,operation:op.operation,snapshot:op.snapshot};writes++}
 if(drop){drop=false;throw Error('Synthetic network interruption')}
 return Response.json({committed:cloud,current:cloud});
};
const client=()=>createSyntheticPilot({endpoint,fetcher,token:async()=>'fictional-session',makeId:()=>('00000000-0000-4000-8000-'+String(++n).padStart(12,'0'))});
const a=client(),b=client();
assert.equal(requests.length,0);await assert.rejects(a.writeFixture(0),/Read first/);assert.equal(requests.length,0);
await a.read();assert.equal(a.status().revision,0);assert.equal(requests.join(),'GET');await a.writeFixture(0);assert.equal(a.status().revision,1);
await b.read();assert.equal(b.status().revision,1);assert.equal(b.status().fixture,0);
drop=true;await assert.rejects(a.writeFixture(1));assert.equal(a.status().retryPending,true);assert.equal(a.status().revision,1);
await a.retry();assert.equal(a.status().revision,2);assert.equal(writes,2);
conflict=true;await assert.rejects(b.writeFixture(2),/409/);assert.equal(b.status().loaded,false);assert.equal(b.status().retryPending,false);conflict=false;await b.read();assert.equal(b.status().revision,2);assert.equal(b.status().fixture,1);
await b.writeFixture(2);await a.read();assert.equal(a.status().revision,3);assert.equal(a.status().fixture,2);
await assert.rejects(a.writeFixture({roster:[]}),/Read first/);
a.stop();await assert.rejects(a.read(),/unavailable/);assert.equal(a.status().revision,0);
console.log('PASS: no implicit network calls; explicit read/write, second session visibility, idempotent lost-response retry, conflict recovery, fixture-only payload, stop.');
let finish;
const inFlight=createSyntheticPilot({endpoint,token:async()=>'fictional-session',fetcher:async()=>new Promise(r=>finish=r)});
const reading=inFlight.read();await new Promise(r=>setImmediate(r));inFlight.stop();finish(Response.json({current:cloud}));await assert.rejects(reading,/stopped/);assert.equal(inFlight.status().revision,0);
console.log('PASS: stopping during an in-flight read discards the result.');
