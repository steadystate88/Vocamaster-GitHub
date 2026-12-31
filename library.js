import { exportSet } from "./word.js";
import { api, date, matchesSet, setLabel, ratings } from "./data.js";
import { html, icon, button, $, notify, player } from "./ui.js";
import { deckRow } from "./dashboard.js";
import { sortControl, bindSort, sortedSets, orderEntries } from "./sets.js";

export function library(view, ctx, { deckId, weak }) {
  const editor = $("#editor");
  let entryOrder = "newest";
  const ranks = new Map();
  let visible=[], reading;
  function stopReading(){
    if(!reading)return;
    const {panel,voice}=reading;
    reading=null;
    if(voice) voice.onend=voice.onerror=null;
    speechSynthesis.cancel();
    if(speechSynthesis.paused)speechSynthesis.resume();
    panel.classList.remove("reading");
    $("[data-action=speak]",panel).disabled=false;
    $("[data-action=pauseReading]",panel).disabled=true;
    $("[data-action=pauseReading]",panel).textContent="Pause";
    $("[data-action=stopReading]",panel).disabled=true;
    $("small",panel).textContent="";
  }
  function readAloud(items,id){
    stopReading();
    if(!window.speechSynthesis || !window.SpeechSynthesisUtterance)
      return notify("Read aloud needs a browser with speech synthesis.");
    if(!items.length)return notify("No expressions to read.");
    const play=view.querySelector('[data-action=speak][data-id="'+id+'"]');
    const panel=play.closest(".player");
    panel.classList.add("reading");
    play.disabled=true;
    $("[data-action=pauseReading]",panel).disabled=false;
    $("[data-action=stopReading]",panel).disabled=false;
    const parts=items.flatMap((e,index)=>[e.expression,e.meaning].flatMap((text,side)=>
      (text.trim().match(/[\s\S]{1,160}(?:\s+|$)|[\s\S]{1,160}/g)||[]).map(chunk=>({chunk,index,side}))));
    const session=reading={panel,paused:false};
    let i=0;
    function next(){
      if(reading!==session)return;
      if(session.paused){session.waiting=true;return}
      if(i===parts.length){stopReading();return}
      const {chunk,index,side}=parts[i++];
      $("small",panel).textContent=(index+1)+" of "+items.length+" · "+(side?"Meaning":"Expression");
      const voice=new SpeechSynthesisUtterance(chunk);
      voice.lang=/[가-힣]/.test(chunk)?"ko-KR":"en-US";
      session.voice=voice;
      voice.onend=next;
      voice.onerror=()=>{
        if(reading!==session)return;
        stopReading();notify("Unable to read aloud. Check your device's speech voices.");
      };
      speechSynthesis.speak(voice);
    }
    session.next=next;
    next();
  }
  let sort = -1,
    dir = 1,
    status = "",
    favorites = false,
    search = "";
  const active = () => ctx.data.sets.find((d) => d.id === deckId);
  const entry = (id) => ctx.data.words.find((e) => e.id === id);
  function draw() {
    stopReading();
    const d = active();
    view.classList.add("library-view");
    view.classList.toggle("single-set",!!d);
    view.innerHTML =
      (d
        ? `<div class="deck-tools">${button("Library", "go", 1)}${button("Add expression","add","","btn primary")}<details><summary>Set options</summary><div class="deck-details"><p>Original title: ${html(d.originalTitle)}<br>${html(d.filename || (d.manual ? "Created manually" : "Merged set"))} · Updated ${date(d.modified)}</p>
 <div class="row">${button("Rename", "rename")}
 ${["csv", "docx"].map((f) => `<button class="btn" data-action="export-${f}">Export ${f.toUpperCase()}</button>`).join("")}
 </div></div></details></div>`
        : weak
          ? button("Practice weak expressions", "weak", "", "btn primary")
          : "") +
      `<div class="search-field"><input type="search" class="search" aria-label="Search" placeholder="${d ? "Search this set" : weak ? "Search across sets" : "Search titles, filenames or expressions"}" value="${html(search)}"><button data-action="clearSearch" aria-label="Clear search" ${search?"":"hidden"}><span aria-hidden="true">&times;</span></button></div><div id="results"></div>`;
    if (!d && !weak) {
      $("#results", view).insertAdjacentHTML(
        "beforebegin",
        '<div class="row set-tools">' +
          sortControl() +
          button("Create New Set","createSet","","btn primary") +
          button("Delete sets","deleteSets","","btn danger",!ctx.data.sets.length) +
          button(
            "Merge sets",
            "merge",
            "",
            "btn primary",
            ctx.data.sets.length < 2,
          ) +
          "</div>",
      );
      bindSort(view, results);
    }
    $(".search", view).oninput = (e) => {
      search = e.target.value;
      $("[data-action=clearSearch]",view).hidden=!search;
      results();
    };
    if(d) $(".deck-tools",view).insertAdjacentHTML("beforeend",player(d));
    if(!d && !weak){
      $(".set-tools",view).insertAdjacentHTML("afterend",'<label class="read-order">Playback order<select><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="random">Random</option></select></label>');
      $(".read-order select",view).onchange=event=>{stopReading();entryOrder=event.target.value};
    }
    results();
  }
  function results() {
    stopReading();
    const { sets, words, difficult } = ctx.data,
      d = active(),
      term = search.trim().toLowerCase();
    const matches = sets.filter((s) => matchesSet(s, term)),
      showSets = !d && !weak && (!term || matches.length);
    const output = $("#results", view);
    output.innerHTML = showSets
      ? "<section>" +
        (sortedSets(matches)
          .map((s) => deckRow(s, ctx.data))
          .join("") || "<p>Create a new set or import documents in Settings.</p>") +
        "</section>"
      : "";
    if (!d && !weak && !term) return;
    const labels = new Map(sets.map((s) => [s.id, setLabel(s, sets)]));
    const values = (e) => [
      +e.favorite,
      e.expression,
      e.meaning,
      labels.get(e.setId),
      e.progress.status,
      e.progress.reviews,
    ];
    const rows = (
      d ? orderEntries(d.entries, entryOrder, ranks) : weak ? difficult : words
    ).filter(
      (e) =>
        (!favorites || e.favorite) &&
        (!status || status === e.progress.status) &&
        (!term ||
          values(e)
            .slice(1)
            .some((v) => String(v).toLowerCase().includes(term)) ||
          (!d && matches.some((s) => s.id === e.setId))),
    );
    if (sort >= 0)
      rows.sort(
        (a, b) =>
          dir *
          String(values(a)[sort]).localeCompare(
            String(values(b)[sort]),
            undefined,
            { numeric: true },
          ),
      );
    visible=rows;
    output.insertAdjacentHTML(
      "beforeend",
      `<div class="row table-controls"><select aria-label="Status" id="status"><option value="">All statuses</option>${["New", ...ratings].map((s) => `<option ${s === status ? "selected" : ""}>${html(s)}</option>`).join("")}</select><label><input type="checkbox" id="favorites" ${favorites ? "checked" : ""}>Favorites</label><small>${rows.length} expressions</small></div>
 <div class="table-wrap"><table><thead><tr>${["★", "Expression", "Meaning", "Set", "Status", "Reviews"].map((s, i) => `<th aria-sort="${sort === i ? (dir === 1 ? "ascending" : "descending") : "none"}">${button(s + (sort === i ? (dir === 1 ? " ↑" : " ↓") : ""), "sort", i, "")}</th>`).join("")}<th>Actions</th></tr></thead><tbody>
 ${rows.map((e) => `<tr><td><button aria-label="Toggle favorite" aria-pressed="${e.favorite}" data-action="favorite" data-id="${e.id}">${icon("star", 18, e.favorite ? "#ffc04a" : "none")}</button></td><td>${html(e.expression)}</td><td>${html(e.meaning)}</td><td>${html(labels.get(e.setId))}</td><td class="${e.progress.status === "Mastered" ? "good" : e.progress.status === ratings[0] ? "bad" : ""}">${html(e.progress.status)}</td><td>${e.progress.reviews}</td><td><button aria-label="Edit expression" data-action="edit" data-id="${e.id}">${icon("pencil", 16)}</button><button aria-label="Delete expression" data-action="remove" data-id="${e.id}">${icon("trash-2", 16)}</button></td></tr>`).join("")}
 </tbody></table></div>`,
    );
    if (d) {
      $("#status", view).insertAdjacentHTML(
        "afterend",
        `<select id="entry-order" aria-label="Entry order">
        ${sort >= 0 ? '<option value="column" disabled>Sorted by column</option>' : ""}
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="random">Random</option>
      </select>${sort < 0 && entryOrder === "random" ? button("Shuffle again", "reshuffle") : ""}`,
      );
      const control = $("#entry-order", view);
      control.value = sort >= 0 ? "column" : entryOrder;
      control.onchange = () => {
        sort = -1;
        entryOrder = control.value;
        ranks.clear();
        results();
      };
    }
    const column = document.createElement("select");
    column.className = "column-sort";
    column.setAttribute("aria-label", "Sort by column");
    column.add(new Option("Sort by…", ""));
    ["Favorite","Expression","Meaning","Set","Status","Reviews"].forEach((name,i)=>{
      for(const direction of [1,-1])
        column.add(new Option(name+(direction===1?" ↑":" ↓"),i+":"+direction));
    });
    column.value=sort<0?"":sort+":"+dir;
    column.onchange=()=>{
      [sort,dir]=column.value?column.value.split(":").map(Number):[-1,1];
      results();
    };
    $(".table-controls",view).append(column);
    $("#status", view).onchange = (e) => {
      status = e.target.value;
      results();
    };
    $("#favorites", view).onchange = (e) => {
      favorites = e.target.checked;
      results();
    };
  }
  async function save(path, body, del = false) {
    const pos = $(".table-wrap", view)?.scrollTop || 0;
    await api(path, body, del ? "DELETE" : "POST");
    editor.close();
    await ctx.refresh();
    if (!view.isConnected) return;
    if (deckId && !active()) return ctx.go(1);
    draw();
    if ($(".table-wrap", view)) $(".table-wrap", view).scrollTop = pos;
    notify(del ? "Deleted" : "Changes saved");
  }
  function manageSets(remove) {
    const sets=sortedSets(ctx.data.sets);
    editor.innerHTML=`<form><h2>${remove?"Delete sets":"Create New Set"}</h2>
      ${remove ? `<fieldset class="merge-list"><legend>Select sets to delete</legend>
        ${sets.map(d=>`<label><input type="checkbox" name="ids" value="${d.id}">${html(setLabel(d,sets))} (${d.entries.length})</label>`).join("")}</fieldset>
        <p id="selection" aria-live="polite"></p>` :
        '<label>Set name<input class="search" name="title" required maxlength="255" autofocus></label>'}
      <p role="alert" class="danger"></p>
      <button type="submit" class="btn ${remove?"danger outline":"primary"}">${remove?"Delete selected":"Create set"}</button>
      ${button("Cancel","cancelEdit")}</form>`;
    const form=$("form",editor), submit=$("[type=submit]",form);
    const selected=()=>new FormData(form).getAll("ids").map(Number);
    function update(){
      if(!remove) return;
      const ids=selected();
      submit.disabled=!ids.length || !!form.dataset.busy;
      const count=sets.reduce((n,d)=>n+(ids.includes(d.id)?d.entries.length:0),0);
      $("#selection",form).textContent=ids.length+" sets selected · "+count+" expressions";
    }
    form.onchange=update;
    update();
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      const ids=selected();
      if(remove && !confirm("Delete "+$("#selection",form).textContent+" from all synced devices?\n\n"+
        sets.filter(d=>ids.includes(d.id)).map(d=>setLabel(d,sets)).join("\n"))) return;
      submit.disabled=true;
      form.dataset.busy="true";
      try{
        const result=remove?await api("deleteSets",{ids}):await api("createSet",{title:form.elements.title.value});
        editor.close();
        await ctx.go(1,remove?{}:{deckId:result.id});
        notify(remove?"Deleted "+ids.length+" set(s)":"Set created. Add your first expression.");
      }catch(e){
        $("[role=alert]",form).textContent=e.message;
        if(!remove){form.elements.title.focus();form.elements.title.select()}
        delete form.dataset.busy;
        submit.disabled=false;
        update();
      }
    };
    editor.showModal();
  }
  function mergeDialog() {
    const sets = sortedSets(ctx.data.sets);
    editor.innerHTML = `<form><h2>Merge sets</h2>
    <label>New set name<input class="search" name="title" required maxlength="255" autofocus></label>
    <fieldset class="merge-list"><legend>Select two or more sets</legend>
    ${sets.map((d) => `<label><input type="checkbox" name="sources" value="${d.id}">${html(setLabel(d, sets))} (${d.entries.length})</label>`).join("")}
    </fieldset>
    <p id="merge-count" aria-live="polite"></p>
    <p>The new set will replace the selected sets. All entries, including duplicates, favorites and learning progress, will be kept.</p>
    <button class="btn primary" type="submit" disabled>Merge and remove originals</button>${button("Cancel", "cancelEdit")}
    <p role="alert"></p></form>`;
    const form = $("form", editor),
      submit = $("[type=submit]", form);
    const selection = () => new FormData(form).getAll("sources").map(Number);
    function update() {
      const ids = selection();
      const count = sets.reduce(
        (n, d) => n + (ids.includes(d.id) ? d.entries.length : 0),
        0,
      );
      $("#merge-count", form).textContent =
        ids.length + " sets selected · " + count + " expressions";
      submit.disabled =
        ids.length < 2 ||
        !form.elements.title.value.trim() ||
        !!form.dataset.busy;
    }
    form.oninput = update;
    update();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const ids = selection(),
        title = form.elements.title.value.trim();
      if (
        !confirm(
          "Merge " +
            ids.length +
            " sets into “" +
            title +
            "” and remove the original sets?",
        )
      )
        return;
      form.dataset.busy = "true";
      update();
      try {
        const { id } = await api("merge", { ids, title });
        editor.close();
        await ctx.go(1, { deckId: id });
        notify("Merged " + ids.length + " sets into " + title);
      } catch (error) {
        $("[role=alert]", form).textContent = error.message;
        delete form.dataset.busy;
        update();
      }
    };
    editor.showModal();
  }
  function edit(e) {
    const sets = ctx.data.sets;
    editor.innerHTML = `<form><h2>${e ? "Edit" : "Add"} expression</h2>
 <label>Expression<input class="search" name="expression" maxlength="10000" required value="${html(e?.expression)}"></label>
 <label>Meaning<textarea class="search" name="meaning" rows="4">${html(e?.meaning)}</textarea></label>
 <button class="btn primary" type="submit">Save</button>${button("Cancel", "cancelEdit")}
 ${
   e && sets.length > 1
     ? `<select aria-label="Transfer saved expression" name="target"><option value="">Transfer saved expression to…</option>${sets
         .filter((s) => s.id !== e.setId)
         .map(
           (s) => `<option value="${s.id}">${html(setLabel(s, sets))}</option>`,
         )
         .join(
           "",
         )}</select><button class="btn" name="move" disabled>Move</button><button class="btn" name="copy" disabled>Copy</button>`
     : ""
 }
 <p role="alert"></p></form>`;
    const form = $("form", editor),
      target = $("select", form);
    if (target)
      target.onchange = () => {
        form.elements.move.disabled = form.elements.copy.disabled =
          !target.value;
      };
    form.onsubmit = async (event) => {
      event.preventDefault();
      const action = event.submitter?.name;
      const body = action
        ? { target: Number(target.value), copy: action === "copy" }
        : {
            expression: form.elements.expression.value,
            meaning: form.elements.meaning.value,
          };
      if (form.dataset.busy) return;
      form.dataset.busy = "true";
      try {
        await save(e ? "entries/" + e.id : "sets/" + deckId + "/entries", body);
      } catch (err) {
        $("p", form).textContent = err.message;
      } finally {
        delete form.dataset.busy;
      }
    };
    editor.showModal();
  }
  draw();
  return {
    destroy:stopReading,
    reload(){
      if(deckId && !active())return ctx.go(1);
      if(!deckId && !weak) {
        $("[data-action=deleteSets]",view).disabled=!ctx.data.sets.length;
        $("[data-action=merge]",view).disabled=ctx.data.sets.length<2;
      }
      results();
    },
    async action(a, id) {
      const d = active();
      switch (a) {
        case "pauseReading":{
          if(!reading)return;
          const session=reading;
          session.paused=!session.paused;
          $("[data-action=pauseReading]",session.panel).textContent=session.paused?"Resume":"Pause";
          if(session.paused)speechSynthesis.pause();
          else {
            speechSynthesis.resume();
            if(session.waiting){session.waiting=false;session.next()}
          }
          return;
        }
        case "clearSearch":{
          const field=$(".search",view);
          field.value="";
          field.dispatchEvent(new Event("input"));
          field.focus();
          return;
        }
        case "stopReading":return stopReading();
        case "speak":{
          const set=ctx.data.sets.find(s=>s.id===id);
          if(!set)return;
          return readAloud(d?visible:orderEntries(set.entries,entryOrder,new Map()),id);
        }
        case "merge":
          return mergeDialog();
        case "reshuffle":
          ranks.clear();
          return results();
        case "export-docx":
        case "export-csv":
          return exportSet(d, a.slice(7));
        case "sort":
          dir = sort === id ? -dir : 1;
          sort = id;
          results();
          break;
        case "rename": {
          const title = prompt("Set title", d.title);
          if (title) await save("sets/" + deckId, { title });
          break;
        }
        case "createSet":
        case "deleteSets":
          if(!d && !weak) manageSets(a==="deleteSets");
          break;
        case "remove":
          if (confirm("Delete this expression and progress?"))
            await save("entries/" + id, undefined, true);
          break;
        case "favorite":
          await save("entries/" + id, { favorite: !entry(id).favorite });
          break;
        case "edit":
          edit(entry(id));
          break;
        case "add":
          edit();
          break;
        case "cancelEdit":
          editor.close();
          break;
      }
    },
  };
}
