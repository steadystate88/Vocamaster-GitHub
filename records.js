import {decode,encode} from "./backup.js";

export function flatten({sets,events,next,theme}) {
  const rows={"settings:next":next};
  if(typeof theme==="boolean") rows["settings:dark"]=theme;
  for(const {entries,...set} of sets){
    rows["set:"+set.id]=set;
    for(const {progress,...entry} of entries){
      rows["entry:"+entry.id]=entry;
      rows["progress:"+entry.id]=progress;
    }
  }
  for(const event of events){
    const key="event:"+event.entryId+":"+event.reviewed;
    let n=0;
    while(rows[key+":"+n]) n++;
    rows[key+":"+n]=event;
  }
  return rows;
}
export function expand(rows){
  const sets=new Map(), events=[];
  for(const [key,v] of Object.entries(rows)){
    if(key.startsWith("set:")) sets.set(v.id,{...v,entries:[]});
    if(key.startsWith("event:")) events.push(v);
  }
  for(const [key,v] of Object.entries(rows)){
    if(key.startsWith("entry:")) sets.get(v.setId).entries.push({...v,progress:rows["progress:"+v.id]});
  }
  for(const set of sets.values()) set.entries.sort((a,b)=>a.id-b.id);
  events.sort((a,b)=>Date.parse(a.reviewed)-Date.parse(b.reviewed));
  const db=decode(encode({sets:[...sets.values()].sort((a,b)=>a.id-b.id),events,next:rows["settings:next"]??1,theme:rows["settings:dark"]}));
  if(diff(rows,flatten(db)).length) throw Error("Inconsistent records");
  return db;
}
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function diff(a,b){
  return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!same(a[k],b[k])).map(k=>[k,b[k]??null]);
}
export function apply(rows,changes){
  const out={...rows};
  for(const [k,v] of changes) if(v===null) delete out[k]; else out[k]=v;
  return out;
}
// Older clients marked every delete as a full restore. Recognize an already
// committed subset even after the response was lost or the tab was closed.
export function matchingDeletes(base,local,remote){
  const changed=diff(base,remote);
  const touched=new Set();
  for(const [key,value] of changed){
    if(value!==null) continue;
    if(Object.hasOwn(local,key)) return false;
    if(key.startsWith("entry:")) touched.add("set:"+base[key].setId);
  }
  return touched.size>0 && changed.every(([key,value])=>
    value===null || (touched.has(key) && base[key] &&
      same({...base[key],modified:null},{...value,modified:null})));
}
export function reconcile(base,local,remote){
  const merged={...remote};
  for(const [k,v] of diff(base,local)){
    const other=remote[k]??null;
    if(same(v,other)) continue;
    if(!same(base[k]??null,other)){
      if(k==="settings:next") merged[k]=Math.max(v,other);
      else if(k.startsWith("set:") && base[k] && v && other &&
        same({...v,modified:null},{...other,modified:null})) merged[k]=v.modified>other.modified?v:other;
      else return null;
    } else if(v===null) delete merged[k]; else merged[k]=v;
  }
  try { expand(merged); return merged; } catch { return null; }
}
export function combine(remote,local){
  const target=expand(remote),source=expand(local),ids=new Map();
  function remap(id){
    if(!ids.has(id)) ids.set(id,target.next++);
    return ids.get(id);
  }
  for(const set of source.sets){
    set.id=remap(set.id);
    if(target.sets.some(d=>d.title===set.title)) set.title+=" (device)";
    for(const e of set.entries){ e.setId=set.id; e.id=remap(e.id); }
    target.sets.push(set);
  }
  for(const event of source.events) target.events.push({...event,entryId:remap(event.entryId)});
  return flatten(target);
}
