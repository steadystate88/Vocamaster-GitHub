// The writable file is private to the browser origin, never served by Pages.
const filename="vocamaster-files-v1.json";
let generation;
export async function transact(mode,operation,readAll=false,internal=false,protect=false){
  if(!navigator.locks || !navigator.storage?.getDirectory)
    throw Error("File storage requires HTTPS and a browser with private file support.");
  return navigator.locks.request(filename,async()=>{
    const root=await navigator.storage.getDirectory();
    const file=await root.getFileHandle(filename,{create:true});
    const raw=await (await file.getFile()).text();
    const db=raw?JSON.parse(raw):{schema:1,sets:[],next:1,generation:0,events:[]};
    if(db.schema!==1)throw Error("This library needs a newer version of Vocamaster.");
    if(mode==="readwrite"&&!internal&&generation!==undefined&&generation!==db.generation)
      throw Error("Another tab updated this library. Reload before editing.");
    const logs={events:db.events};
    const events={add:item=>db.events.push(item),clear:()=>{db.events=[]}};
    if(protect){
      db.recovery=JSON.stringify({format:"vocabulary-studio-pwa",version:1,exportedAt:new Date().toISOString(),
        data:{sets:db.sets,events:db.events,next:db.next,theme:db.theme}});
      db.replace=true;
    }
    const result=operation(db,{events},logs);
    if(mode==="readwrite"&&(!internal||result)){
      if(!internal){
        db.contentVersion=(db.contentVersion??0)+1;
        db.pending=(db.pending??0)+1;
      }
      db.sequence=(db.sequence??0)+1;
      const output=await file.createWritable();
      try{await output.write(JSON.stringify(db));await output.close()}
      catch(error){await output.abort().catch(()=>{});throw error}
      if(!internal)window.dispatchEvent(new CustomEvent("localchange",{detail:{urgent:protect}}));
    }
    if(generation===undefined||mode==="readwrite"||operation.name==="dashboard")generation=db.generation;
    return result;
  });
}
