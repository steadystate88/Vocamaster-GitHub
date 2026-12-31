import {clientId} from "./config.js";
import {decode,encode} from "./backup.js";
const scope="https://www.googleapis.com/auth/drive.appdata";
const endpoint="https://www.googleapis.com/";
let token="",expires=0,owner="",loading;
export const connected=()=>!!owner && Date.now()<expires;
export const configured=()=>clientId||localStorage.getItem("vocamaster-google-client")||"";
export function loadIdentity(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!loading)loading=new Promise((resolve,reject)=>{
    const tag=document.createElement("script");
    tag.src="https://accounts.google.com/gsi/client";
    tag.onload=resolve;
    tag.onerror=()=>{loading=null;reject(Error("Google sign-in unavailable. Check your connection."))};
    document.head.append(tag);
  });
  return loading;
}
export function disconnect(){token="";expires=0;owner=""}
export async function connect(id){
  if(!/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(id))
    throw Error("Enter a Google OAuth Web client ID, not a secret.");
  if(!window.google?.accounts?.oauth2){
    await loadIdentity();
    throw Error("Google sign-in is ready. Tap Connect again.");
  }
  const auth=await new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:id,scope,include_granted_scopes:false,
      callback:r=>r.access_token?resolve(r):reject(Error("Google Drive access was not granted.")),
      error_callback:()=>reject(Error("Sign-in was closed or blocked. Allow pop-ups and retry."))
    });
    client.requestAccessToken({prompt:"select_account"});
  });
  disconnect();
  token=auth.access_token;
  expires=Date.now()+(Number(auth.expires_in)-60)*1000;
  try{
    const {user}=await api("drive/v3/about?fields=user(permissionId)");
    if(!user?.permissionId)throw Error("Could not identify the Drive account.");
    owner=user.permissionId+":"+id;
    localStorage.setItem("vocamaster-google-client",id);
    return owner;
  }catch(e){disconnect();throw e}
}
async function api(path,options={}){
  if(!token || Date.now()>=expires)throw Error("Reconnect Google Drive in Settings.");
  const session=token;
  const r=await fetch(endpoint+path,{...options,cache:"no-store",signal:AbortSignal.timeout(45000),
    headers:{...options.headers,Authorization:"Bearer "+session}});
  if(session!==token)throw Error("Google account changed.");
  if(r.status===401){disconnect();throw Error("Reconnect Google Drive in Settings.")}
  if(!r.ok)throw Error("Google Drive error "+r.status+". Check Drive API access and available storage.");
  return r.status===204?null:r.json();
}
export async function list(){
  let pageToken="";
  const files=[];
  do{
    const params=new URLSearchParams({spaces:"appDataFolder",q:"trashed = false and appProperties has { key='app' and value='vocamaster1' }",
      fields:"nextPageToken,files(id,name,createdTime,appProperties)",pageSize:"100"});
    if(pageToken)params.set("pageToken",pageToken);
    const page=await api("drive/v3/files?"+params);
    files.push(...page.files);
    pageToken=page.nextPageToken;
  }while(pageToken);
  return files.sort((a,b)=>b.createdTime.localeCompare(a.createdTime));
}
export const account=()=>owner;
export async function read(file){
  const json=await api("drive/v3/files/"+encodeURIComponent(file.id)+"?alt=media");
  return decode(JSON.stringify(json));
}
// Immutable generations: two devices writing the same parent never overwrite one another.
export function heads(files){
  const states=files.filter(f=>f.appProperties.kind==="state");
  const parents=new Set(states.flatMap(f=>Object.entries(f.appProperties).filter(([k])=>k.startsWith("parent")).map(([,v])=>v)));
  return states.filter(f=>!parents.has(f.id));
}
export async function save(data,kind,parents=[]){
  const payload=encode(data);
  decode(payload);
  const appProperties={app:"vocamaster1",kind};
  parents.forEach((p,i)=>appProperties["parent"+i]=p.id);
  const meta={name:"Vocamaster-"+kind+"-"+new Date().toISOString()+".json",parents:["appDataFolder"],appProperties};
  const boundary="vm"+crypto.randomUUID();
  const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",JSON.stringify(meta),
    "\r\n--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",payload,"\r\n--"+boundary+"--\r\n"]);
  const file=await api("upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,appProperties",{
    method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body});
  if(JSON.stringify(await read(file))!==JSON.stringify(data))throw Error("Could not verify Drive copy. Reconnect before editing.");
  return file;
}
export async function prune(files){
  // Prune only superseded generations, oldest ancestors first. Never delete manual copies.
  const active=new Set(heads(files).map(f=>f.id));
  const old=files.filter(f=>f.appProperties.kind==="state"&&!active.has(f.id)).slice(5);
  for(const file of old.reverse())await api("drive/v3/files/"+encodeURIComponent(file.id),{method:"DELETE"});
}
