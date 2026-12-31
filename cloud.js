import {snapshot,commitSync,restoreBackup} from "./store.js";
import {flatten,expand,diff,reconcile,combine} from "./records.js";
import {encode,decode} from "./backup.js";
import {download} from "./word.js";
import {$,notify} from "./ui.js";

let status="Connecting…",detail="",last="",pending=0,choice,refresh,timer,running;
const summary=db=>db.sets.length+" sets · "+db.sets.reduce((n,d)=>n+d.entries.length,0)+" expressions · "+db.events.length+" reviews";
import * as drive from "./drive.js";
import {clientId} from "./config.js";
export function paint(){
  const indicator=$("#syncStatus");
  if(indicator){
    indicator.hidden=status==="Synced"||status==="Local files";
    indicator.textContent=status==="Pending"?"Saving…":status;
    indicator.title=detail;
  }
  if($("#syncBadge")) $("#syncBadge").textContent="☁  "+status;
  if(!$("#cloudState")) return;
  $("#connectDrive").hidden=drive.connected();
  $("#disconnectDrive").hidden=!drive.connected();
  $("#driveId").hidden=!!clientId || drive.connected();
  $("#syncNow").disabled=$("#saveCloud").disabled=!drive.connected();
  $("#cloudState").textContent=status+" · "+pending+" pending · Last sync: "+(last?new Date(last).toLocaleString():"not yet");
  $("#cloudDetail").textContent=detail;
  $("#choices").hidden=!choice;
  if(choice){
    $("#localChoice").textContent=choice.empty?"Upload this library":"Use device library";
    $("#bothChoice").hidden=choice.empty||choice.branches;
    $("#cloudChoice").hidden=choice.empty||choice.branches;
    $("#cloudChoice").textContent=choice.empty?"Use empty cloud library":"Use cloud library";
  }
}
function show(label,text=""){
  status=label;detail=text;paint();
}
function schedule(){
  clearTimeout(timer);
  timer=setTimeout(()=>sync(),1800);
}
async function exchange(action){
  const s=await snapshot();
  last=s.sync?.last;
  pending=s.pending;
  if(!navigator.onLine) return show("Offline","Changes stay on this device until it reconnects.");
  if(!drive.connected())return show(s.sync?"Reconnect Drive":"Local files",summary(s.data)+". Connect Google Drive to sync.");
  const owner=drive.account();
  if(s.sync && owner!==s.sync.owner){
    drive.disconnect();
    throw Error("Connect the original Google account and client ID for this library.");
  }
  const files=await drive.list(), heads=drive.heads(files);
  const revision=heads.map(h=>h.id).sort().join(":");
  if(s.sync && !heads.length)throw Error("No shared library found. Check your account before restoring.");
  if(s.sync?.revision===revision&&!s.pending&&!choice){
    last=new Date().toISOString();refresh(s.contentVersion);
    return show("Synced",summary(s.data));
  }
  const branches=heads.length>1;
  const valid=action&&choice?.revision===revision&&choice.sequence===s.sequence&&owner===choice.owner;
  const local=flatten(s.data),base=s.sync?.base??{"settings:next":1};
  const remote=heads.length?flatten(await drive.read(heads[0])):{"settings:next":1};
  const changes=diff(base,remote);
  const initial=!s.sync&&(s.data.sets.length||s.data.events.length||s.recovery);
  let merged=initial||s.replace&&changes.length?null:reconcile(base,local,remote);
  if(!diff(remote,local).length)merged=remote;
  if(branches)merged=null;
  if(valid){
    merged=action==="local"?local:action==="both"?combine(remote,local):remote;
    if(action!=="local")await drive.save(s.data,"device");
  }
  if(!merged){
    choice={owner,revision,sequence:s.sequence,empty:!heads.length,branches};
    return show("Choose library",branches?
      "Simultaneous saves detected. Both copies are safe. Inspect View backups, restore the preferred version if needed, then use the device library to resolve.":
      "Device: "+summary(s.data)+". Drive: "+summary(expand(remote))+". Choose one library or keep both as separate copies.");
  }
  choice=null;
  const data=expand(merged),incoming=diff(local,merged).length>0;
  let rev=revision;
  if(branches || !heads.length || diff(remote,merged).length){
    if(branches)for(const head of heads)await drive.save(await drive.read(head),"conflict");
    const file=await drive.save(data,"state",heads);
    rev=file.id;
    const current=await drive.list();
    if(drive.heads(current).length!==1||drive.heads(current)[0].id!==rev){
      schedule();return show("Checking concurrent saves");
    }
    await drive.prune(current);
  }
  const stamp=new Date().toISOString();
  if(!await commitSync(s.sequence,{base:merged,owner,revision:rev,last:stamp},incoming?data:null,!incoming?s:null)){
    schedule();return;
  }
  pending=0;last=stamp;show("Synced",summary(data));
  refresh(incoming?undefined:s.contentVersion);
}
async function sync(action){
  if(running){await running;return sync(action)}
  clearTimeout(timer);
  running=exchange(action).catch(e=>{
    if(e.stale)schedule();
    show("Sync paused",e.message+" Local changes are saved.");
  }).finally(()=>{running=null});
  return running;
}
export function startCloud(callback){
  refresh=callback;
  window.addEventListener("localchange",event=>{
    pending++;show(navigator.onLine?"Pending":"Offline");
    if(event.detail?.urgent)sync();else schedule();
  });
  for(const name of ["online","offline","focus","pageshow"]) window.addEventListener(name,schedule);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden || pending)sync()});
  setInterval(()=>{if(!document.hidden&&navigator.onLine&&!running)sync()},60000);
  sync();
}
export function cloudPanel(view){
  view.insertAdjacentHTML("afterbegin",`<section><h2>Google Drive sync</h2>
  <p>Your offline copy stays in a private browser file. Connect the same Google account on each device. Reconnect when access expires.</p>
  <input id="driveId" class="search" aria-label="Google Web client ID" placeholder="Google OAuth Web client ID">
  <button id="connectDrive" class="btn primary">Connect Google Drive</button>
  <button id="disconnectDrive" class="btn outline">Disconnect</button>
  <p id="cloudState" role="status"></p><p id="cloudDetail"></p>
  <div id="choices" hidden><div class="row"><button class="btn primary" id="localChoice"></button><button class="btn outline" id="bothChoice">Keep both</button><button class="btn outline" id="cloudChoice"></button></div></div>
  <p>While connected, edits sync automatically. After reopening the app, reconnect to check for changes. Anyone using this browser profile can access the offline copy.</p>
  <div class="row"><button id="syncNow" class="btn primary">Sync now</button><button class="btn outline" id="saveCloud">Back up now</button><button class="btn outline" id="listCloud">View backups</button></div>
  <p>Drive keeps five previous versions plus the current library. Manual backups are kept separately.</p><div id="cloudFiles"></div></section>`);
  paint();
  function bind(button,fn){
    button.onclick=async()=>{
      button.disabled=true;
      try{await fn()}catch(e){notify(e.message)}finally{button.disabled=false}
    };
  }
  $("#driveId").value=drive.configured();
  if(navigator.onLine)drive.loadIdentity().catch(()=>{});
  bind($("#connectDrive"),async()=>{
    await drive.connect(clientId || $("#driveId").value.trim());
    choice=null;
    await sync();
  });
  bind($("#disconnectDrive"),()=>{drive.disconnect();choice=null;show("Local files","Drive disconnected. This browser retains its local file.")});
  bind($("#syncNow"),()=>sync());
  for(const mode of ["local","both","cloud"]) bind($("#"+mode+"Choice"),()=>{
    if(confirm({local:"Use this device as the shared library, replacing any cloud data?",both:"Add all device sets and history as separate copies in the cloud?",cloud:"Back up this device to the cloud and replace its data with the cloud library?"}[mode]))return sync(mode);
  });
  const files=$("#cloudFiles");
  async function list(){
    const s=await snapshot();
    if(drive.connected()&&s.sync&&s.sync.owner!==drive.account())throw Error("Wrong Google account.");
    const keys=navigator.onLine&&drive.connected()?await drive.list():[];
    files.replaceChildren();
    function item(label,read){
      const row=document.createElement("article"),title=document.createElement("p");
      title.textContent=label;
      row.append(title);
      for(const op of ["Download","Restore"]){
        const btn=document.createElement("button");
        btn.className="btn outline";btn.textContent=op;
        bind(btn,async()=>{
          const raw=await read(),db=decode(raw);
          if(op==="Download") return download(raw,"Vocamaster-backup.json","application/json");
          if(confirm("Replace your library across devices with "+summary(db)+"?")){
            await restoreBackup(raw);
            refresh();await sync();
          }
        });
        row.append(btn);
      }
      files.append(row);
    }
    if(s.recovery)item("Last device recovery copy · "+new Date(JSON.parse(s.recovery).exportedAt).toLocaleString(),()=>s.recovery);
    for(const f of keys){
      item(f.appProperties.kind+" - "+new Date(f.createdTime).toLocaleString(),async()=>encode(await drive.read(f)));
    }
    if(!files.children.length)files.textContent=navigator.onLine?"No backups yet.":"Reconnect to view cloud backups.";
  }
  bind($("#listCloud"),list);
  bind($("#saveCloud"),async()=>{
    await sync();
    const s=await snapshot();
    if(status!=="Synced"||s.pending) throw Error("Finish syncing before creating a cloud backup.");
    await drive.save(s.data,"manual");
    await list();notify("Cloud backup verified.");
  });
}
