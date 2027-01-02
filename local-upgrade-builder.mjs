// Pinned v1.1 local-only release candidate. No cloud paths or new production data format.
// Default CLI output is the isolated DEV preview, never a production deployment.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const baseline='fe350795ef4818393937279020e814c61d96b11afb225e8c77b5e03bfcbed46d';
const replaceOnce=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Unexpected baseline marker: '+a.slice(0,90));return s.replace(a,b)};
const verification=`
function backupCanon12(x){return Array.isArray(x)?x.map(backupCanon12):x!==null&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,backupCanon12(x[k])])):x}
function backupCheck12(b,local){
 if(!validBackup(b)||!validExtras100(b))throw Error('Unsupported or damaged backup.');
 const saved=[b.game,...b.history],ids=saved.map(g=>g.id);
 const identityReview=ids.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(ids).size!==ids.length||b.history.some(g=>g.active===true);
 const counts={players:b.roster.length,games:b.history.length,plays:saved.reduce((n,g)=>n+g.events.length,0),active:b.game.active===true};
 const projection=x=>backupCanon12({roster:x.roster,game:x.game,history:x.history});
 const matches=!!local&&JSON.stringify(projection(b))===JSON.stringify(projection(local));
 return {counts,matches,identityReview};
}
function backupMessage12(result){
 const c=result.counts;
 return c.players+' players · '+c.games+' saved games · '+c.plays+' recorded plays'+(c.active?' · active game':'')+'. '+(result.identityReview?'Backup needs identity review before migration.':result.matches?'Scoring records match this device.':'Scoring records differ from this device. No data was changed.');
}
async function verifyBackup12(input){
 const out=$('verifyBackupStatus12'),file=input.files?.[0];input.value='';
 if(!file)return;
 try{
  if(file.size>20*1024*1024)throw Error('Backup is too large for this checker.');
  const b=JSON.parse(await file.text());
  if(dataBlocked100){const r=backupCheck12(b,null);out.textContent=backupMessage12(r)+' Current device records need recovery review.';return}
  const current=makeBackup100();
  const check=backupCheck12(b,current);
  // Compare against persisted scoring, not an unsaved screen. Normalize saved games as v1.1 loads them.
  const stored=raw100();
  for(const [key,value] of [['th-roster',roster],['th-game',game],['th-history',history]]){
   const raw=stored[key];
   if(raw===null){if((key==='th-roster'||key==='th-history')&&value.length||key==='th-game'&&(value.active||value.events.length||value.opp||value.notes))throw Error('Current device has unsaved scoring changes. Save or recover before comparing.');continue}
   const parsed=JSON.parse(raw);
   const normalized=key==='th-game'?normalizeGame(parsed):key==='th-history'?parsed.map(g=>{const h=normalizeGame(g);delete h.active;return h}):parsed;
   if(JSON.stringify(backupCanon12(normalized))!==JSON.stringify(backupCanon12(value)))throw Error('Current device has unsaved scoring changes. Save or recover before comparing.');
  }
  out.textContent=backupMessage12(check)+(b.version===2?' Device preferences are not compared.':' Legacy backup has no device preferences.');
 }catch(e){out.textContent=e instanceof SyntaxError?'Backup could not be read. No data was changed.':e.message||'Backup could not be verified.'}
}
`;
export function buildLocalCandidate(source,{preview=true}={}){
 if(createHash('sha256').update(source).digest('hex')!==baseline)throw Error('Production baseline differs: re-review before building.');
 let s=source;
 const rep=(a,b)=>{s=replaceOnce(s,a,b)};
 rep("const APP_VERSION='1.1';","const APP_VERSION='1.2';");
 rep('<small>Version v1.1</small>','<small>Version v1.2 · Local mode</small>');
 rep('Release notes · v1.1','Release notes · v1.2');
 rep('No account or cloud sync. · v1.1','No account or cloud sync. · v1.2');
 rep('<small id="backupHealth100">','<button onclick="$(\'verifyBackupFile12\').click()" type="button" style="width:100%;margin-top:8px">Verify backup</button><input id="verifyBackupFile12" type="file" accept=".json,application/json" hidden onchange="verifyBackup12(this)"><p id="verifyBackupStatus12" role="status" aria-live="polite"><small>Check a backup against this device without restoring it.</small></p><small id="backupHealth100">');
 rep('function validBackup(b){',verification+'\nfunction validBackup(b){');
 rep('<p>Edit individual plays during a game or in saved games. Change a player, shot or stat, add a missed play, or delete a mistake. Recorded final scores stay separate. Your stats stay on this device.</p>','<p>Verify an exported backup without replacing your stats. All scoring, saved games and settings stay local. No cloud uploads or account required.</p>');
 // Keep v1.1 data-release marker and legacy th-* keys intentionally. No migration required.
 if(!preview)return s;
 // The published DEV preview has no direct access to legacy localStorage keys or network.
 s=s.replace(/\blocalStorage\b/g,'localPreview12');
 rep('<script>','<script>\n'+`const localPreview12=(()=>{
 const allowed=new Set(['th-roster','th-game','th-history','th-last-mode','th-last-player','th-my-player','th-schedule-cache','th-theme','th-wake-pref','th-backup-count','th-data-release','th-recovery-v1']);
 const k='tahoma-dev:local-upgrade-12';let raw=window.localStorage.getItem(k);let data=raw===null?{}:JSON.parse(raw);
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.entries(data).some(([key,value])=>!allowed.has(key)||typeof value!=='string'))throw Error('Invalid DEV preview data');
 function check(key){if(!allowed.has(key))throw Error('Unknown DEV key')}
 function put(key,value){check(key);if(window.localStorage.getItem(k)!==raw)throw Error('Another preview tab changed data. Reopen.');const next={...data};if(value===null)delete next[key];else next[key]=String(value);const encoded=JSON.stringify(next);window.localStorage.setItem(k,encoded);data=next;raw=encoded}
 return {getItem(key){check(key);return data[key]??null},setItem:put,removeItem(key){put(key,null)}};
})();\n`);
 rep('<title>Tahoma Hoops Stats</title>','<title>Tahoma Hoops DEV · Local upgrade 1.2</title>');
 rep('<link rel="manifest" href="manifest.json"><link rel="apple-touch-icon" href="icon-192.png"><link rel="icon" href="icon-192.png">','<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">');
 rep('<small>Version v1.2 · Local mode</small>','<small>DEV preview v1.2 · Fictional data only</small>');
 rep('async function restoreBackup(input){','async function restoreBackup(input){alert("Restore is disabled in this DEV preview. Do not import real backups.");input.value="";return;');
 rep('async function shareRoster(){','async function shareRoster(){alert("Roster sharing is disabled in DEV.");return;');
 rep('function importRosterLink(hash=location.hash){','function importRosterLink(hash=location.hash){return;');
 rep('async function checkAppUpdate(manual=false){','async function checkAppUpdate(manual=false){updateMessage("DEV preview · no production update checks.");return;');
 rep('async function setupOffline(){','async function setupOffline(){$("offlineStatus").textContent="DEV preview · no service worker registered.";return;');
 rep('async function refreshSchedule(manual=false){','async function refreshSchedule(manual=false){$("scheduleStatus").textContent="Fictional local schedule only.";drawSchedule();drawLinkedInfo();return;');
 rep('function scheduleDirections(i){','function scheduleDirections(i){return;');
 rep('<main>','<main><p role="status" style="background:#152a45;color:white;border-radius:10px;padding:10px;margin:0 0 8px">DEV preview · Fictional stats only. Your live app is unchanged.</p>');
 return s;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Usage: node local-upgrade-builder.mjs /path/to/production/index.html local-upgrade-dev.html');
 writeFileSync(output,buildLocalCandidate(readFileSync(input,'utf8')));
}
