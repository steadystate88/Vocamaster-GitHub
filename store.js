import { readWord } from "./word.js";
import { migrateTitles, mergeSets } from "./sets.js";
import {
  append,
  applyImport,
  select,
  review,
  now,
  requireValue,
} from "./learning.js";
import { encode, decode } from "./backup.js";

import {transact} from "./files.js";
export function exportBackup() {
  return transact(
    "readonly",
    ({ next, sets, theme }, _, logs) => encode({ next, sets, theme, ...logs }),
    true,
  );
}
export async function restoreBackup(raw) {
  const data = decode(raw);
  await transact("readwrite", (db, { events }) => {
    db.generation++;
    db.replace=true;
    db.next = data.next;
    if(typeof data.theme==="boolean") db.theme=data.theme;
    db.sets = migrateTitles(data.sets);
    events.clear();
    for (const item of data.events) events.add(item);
  },false,false,true);
}
function dashboard(db, stores, { events }) {
  const words = db.sets.flatMap((d) => d.entries);
  return {
    sequence:db.contentVersion??0,
    theme:db.theme,
    sets: db.sets,
    events,
    total: words.length,
    mastered: words.filter((e) => e.progress.status === "Mastered").length,
  };
}
function edit(db, { events }, type, id, action, body, remove) {
  if (type === "sets") {
    const d = db.sets.find((d) => d.id === id);
    requireValue(d, "Set no longer exists.");
    if (remove) db.sets = db.sets.filter((d) => d.id !== id);
    else if (action === "entries") append(db, d, body);
    else {
      requireValue(
        body.title?.trim() && body.title.length <= 255,
        "Enter a title up to 255 characters.",
      );
      d.title = body.title;
      d.modified = now();
    }
    return;
  }
  requireValue(type === "entries", "Invalid operation.");
  const d = db.sets.find((d) => d.entries.some((e) => e.id === id));
  requireValue(d, "Expression no longer exists.");
  const e = d.entries.find((e) => e.id === id);
  if (action === "review") {
    events.add(review(e, body.status));
    return;
  }
  d.modified = now();
  if (remove) {
    d.entries = d.entries.filter((e) => e.id !== id);
    return;
  }
  if (body.target) {
    const target = db.sets.find((s) => s.id === body.target);
    requireValue(target && target !== d, "Choose a different set.");
    if (body.copy) append(db, target, e);
    else {
      d.entries = d.entries.filter((x) => x !== e);
      e.setId = target.id;
      e.modified = target.modified = now();
      target.entries.push(e);
    }
    return;
  }
  if (typeof body.favorite === "boolean") e.favorite = body.favorite;
  else {
    requireValue(
      body.expression?.trim() && typeof body.meaning === "string",
      "Enter an expression and meaning.",
    );
    e.expression = body.expression;
    e.meaning = body.meaning;
  }
  e.modified = now();
}
// The former UI's command names are local operations, not HTTP routes.
export async function api(path, body, method) {
  const [command, search] = path.split("?"),
    [type, key, action] = command.split("/"),
    id = Number(key);
  if (type === "dashboard") return transact("readonly", dashboard, true);
  if (type === "createSet") return transact("readwrite", db=>{
    const title=body.title.trim();
    const key=name=>name.trim().normalize("NFKC").toLowerCase();
    requireValue(title && title.length<=255,"Enter a set name up to 255 characters.");
    requireValue(!db.sets.some(d=>key(d.title)===key(title)),
      "That set name already exists. Enter a different name.");
    const id=db.next++, timestamp=now();
    db.sets.push({id,title,originalTitle:title,filename:"",manual:true,checksum:"",
      imported:timestamp,modified:timestamp,entries:[]});
    return {id};
  });
  if (type === "deleteSets") return transact("readwrite",db=>{
    const ids=new Set(body.ids);
    requireValue(ids.size && db.sets.filter(d=>ids.has(d.id)).length===ids.size,
      "The selection changed. Reopen the library and select the sets again.");
    db.sets=db.sets.filter(d=>!ids.has(d.id));
  },false,false,true);
  if (type === "merge")
    return transact("readwrite", (db) => mergeSets(db, body),false,false,true);
  if (type === "import") {
    const query = new URLSearchParams(search),
      mode = query.get("mode");
    const preview = await readWord(body.get("file"));
    return transact(mode === "preview" ? "readonly" : "readwrite", (db) =>
      applyImport(db, preview, mode, Number(query.get("replace"))),false,false,mode==="replace",
    );
  }
  if (type === "cards")
    return transact("readonly", (db) => select(db, body).list);
  return transact("readwrite", (db, stores) =>
    edit(db, stores, type, id, action, body, method === "DELETE"),false,false,method==="DELETE",
  );
}

export function setTheme(value){
  return transact("readwrite",db=>{db.theme=value});
}
export function snapshot(){
  return transact("readonly",(db,_,logs)=>({
    data:{sets:db.sets,next:db.next,theme:db.theme,...logs},
    contentVersion:db.contentVersion??0,sync:db.sync,sequence:db.sequence??0,pending:db.pending??0,
    replace:db.replace,recovery:db.recovery
  }),true);
}
export async function commitSync(sequence,sync,data,acknowledged){
  const result=await transact("readwrite",(db,{events})=>{
    if((db.sequence??0)!==sequence){
      // Record a successful push without overwriting edits made in flight.
      // A newer checkpoint from a second tab always takes precedence.
      if(!acknowledged || db.sync?.owner!==acknowledged.sync?.owner ||
          db.sync?.revision!==acknowledged.sync?.revision) return false;
      db.sync=sync;
      db.pending=Math.max(1,db.pending-acknowledged.pending);
      return "retry";
    }
    if(data){
      db.contentVersion=(db.contentVersion??0)+1;
      db.sets=data.sets;
      db.next=data.next;
      db.theme=data.theme;
      db.generation++;
      events.clear();
      for(const e of data.events) events.add(e);
    }
    db.sync=sync;
    db.pending=0;
    delete db.replace;
    return true;
  },false,true);
  return result===true;
}
