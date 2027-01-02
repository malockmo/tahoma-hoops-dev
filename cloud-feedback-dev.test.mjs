import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./cloud-scoring-integration.html',import.meta.url),'utf8');
const a=html.indexOf('function cloudFeedback14('),b=html.indexOf('function cloudCheckRecord',a);
assert(a>=0&&b>a);
const ui=Object.fromEntries(['previewMode','previewBanner','cloudStatus','cloudEnable','cloudRestore','cloudRetry','previewSignOut'].map(k=>[k,{textContent:'',disabled:false,classList:{toggle(){}}}]));
const context=vm.createContext({$:(k)=>ui[k],navigator:{onLine:true},document:{documentElement:{dataset:{privacyLock:'no'}}},cloudUser:{uid:'demo-owner'},cloudBusy:false,privacyWorking:false,privacyReloading:false,privacyStale:false,dataBlocked100:false,cloudMeta:()=>null,privacyGate(){},cloudSnapshot:()=>({game:1}),cloudSame:(a,b)=>JSON.stringify(a)===JSON.stringify(b)});
vm.runInContext(html.slice(a,b),context);
const meta={owner:'demo-owner',revision:4,base:{game:1},pending:null,conflict:false};
const base={meta,uid:'demo-owner',online:true,busy:false,locked:false,storageFailed:false,stale:false,localMatches:true,validLocal:true};
const cases=[
 [{meta:null},'Local mode'], [{locked:true},'Cloud locked'], [{uid:'other'},'Cloud locked'],
 [{uid:null},'Cloud locked'], [{storageFailed:true},'Reopen app'], [{stale:true},'Reopen app'],
 [{busy:true},'Syncing'], [{meta:{...meta,revision:0}},'Changes to sync'],
 [{meta:{...meta,revision:999}},'Local data kept'], [{validLocal:false},'Local data kept'],
 [{meta:{...meta,conflict:true}},'Sync conflict'], [{online:false},'Offline'],
 [{meta:{...meta,pending:{expected:4}}},'Sync pending'],
 [{localMatches:false},'Changes to sync'], [{},'Synced · rev 4']
];
for(const [patch,msg] of cases){
 const f=context.cloudFeedback14({...base,...patch});
 assert(f.short.includes(msg),JSON.stringify(f));
 if(!msg.startsWith('Synced'))assert.notEqual(f.tone,'confirmed');
}
context.cloudMeta=()=>meta; context.cloudPaint();assert.equal(ui.previewMode.textContent,'DEV · Synced · rev 4');
context.cloudSnapshot=()=>({game:2}); context.cloudPaint();assert.equal(ui.previewMode.textContent,'DEV · Changes to sync');
context.cloudBusy=true;context.cloudPaint();assert.equal(ui.previewMode.textContent,'DEV · Syncing…');
context.cloudBusy=false;context.navigator.onLine=false;context.cloudPaint();assert.match(ui.previewMode.textContent,/Offline/);
context.navigator.onLine=true;context.cloudUser=null;context.cloudPaint();assert.equal(ui.previewMode.textContent,'DEV · Cloud locked');
assert(!ui.cloudStatus.textContent.includes('revision 4'));
assert(html.includes('render=function(...args){const result=authRender12C9.apply(this,args);cloudPaint();'));
assert(html.includes('window.addEventListener("online",cloudPaint);window.addEventListener("offline",cloudPaint);'));
assert(html.includes('Saved to cloud · revision '));
assert(!html.includes('tahoma-hoops-api-prod'));
console.log('PASS: 15 feedback states, 5 actual painter transitions, render/connection wiring, revision acknowledgement, DEV-only route.');
