import { api } from "./data.js";
import { html, icon, button, $, notify } from "./ui.js";
export function imports(view, ctx) {
  view.innerHTML = `<section class="drop">${icon("cloud-upload", 46)}<h2>Drop Word documents here</h2><p>.doc or .docx · Up to 12 MB each</p>${button("Choose files", "choose", "", "btn primary")}<input type="file" hidden accept=".doc,.docx" multiple></section><div id="files"></div>
 <section><h3>Document format</h3><p>The filename without .doc or .docx becomes the set title. A heading or total on the first line is ignored. Put an asterisk before each expression and its meaning on the lines below.</p><pre>Expression 1\n\n*beyond my means\nI can't afford it</pre></section>`;
  const input = $("input", view),
    drop = $(".drop", view),
    items = new Map();
  let serial = 0;
  function add(files) {
    for (const file of files) {
      const id = ++serial,
        box = document.createElement("section");
      items.set(id, { file, box });
      $("#files", view).append(box);
      upload(id);
    }
  }
  async function upload(id, mode = "preview", replace) {
    const { file, box } = items.get(id);
    if (replace && !confirm("Replace this set and its learning progress?"))
      return;
    const heading = "<small>" + html(file.name) + "</small>";
    box.innerHTML = heading + "<p>Processing…</p>";
    try {
      if (file.size > 12 * 1024 * 1024) throw Error("File exceeds 12 MB.");
      const form = new FormData();
      form.append("file", file);
      const result = await api(
        "import?mode=" + mode + (replace ? "&replace=" + replace : ""),
        form,
      );
      if (mode !== "preview") {
        box.remove();
        items.delete(id);
        await ctx.refresh();
        notify("Imported into Vocabulary Library");
        return;
      }
      const { preview: p, matches } = result;
      box.innerHTML =
        heading +
        `<h2>${html(p.title)} · ${p.entries.length} expressions</h2>${p.warnings.map((w) => "<p>" + html(w) + "</p>").join("")}
 <details><summary>Preview expressions</summary>${p.entries.map((e) => "<p><b>" + html(e.expression) + "</b> — " + html(e.meaning) + "</p>").join("")}</details>
 <div class="row">${matches.length ? "<b>Already imported</b>" + matches.map((m) => button("Replace " + html(m.title) + " · " + html(m.filename) + " #" + m.id, "replace:" + m.id, id)).join("") + button("Import separate copy", "copy", id) : button("Confirm import", "save", id, "btn primary")}${button("Cancel", "cancel", id)}</div>`;
    } catch (err) {
      box.innerHTML =
        heading +
        '<p role="alert">' +
        html(err.message) +
        "</p>" +
        button("Preview again", "preview", id) +
        button("Cancel", "cancel", id);
    }
  }
  input.onchange = () => {
    add(input.files);
    input.value = "";
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("drag");
  };
  drop.ondragleave = () => drop.classList.remove("drag");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    add(e.dataTransfer.files);
  };
  return {
    action(a, id) {
      if (a === "choose") return input.click();
      if (a === "cancel") {
        items.get(id).box.remove();
        items.delete(id);
        return;
      }
      const [mode, replace] = a.split(":");
      return upload(id, mode, replace);
    },
  };
}
