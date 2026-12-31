import { api, pct, ratings, setLabel } from "./data.js";
import { sortControl, bindSort, sortedSets, uploadTime } from "./sets.js";
import { $, html, button, bar, icon, shuffle, notify } from "./ui.js";

export function study(view, ctx, { weak, deckId, resume }) {
  const decks = ctx.data.sets;
  const label = (id, fallback = "") => {
    const d = decks.find((d) => d.id === id);
    return html(d ? setLabel(d, decks) : fallback);
  };
  const seen = new Map();
  let cards = [],
    index = 0,
    reverse = false,
    locked = false,
    done = false;
  function options(name, values) {
    return (
      '<select name="' +
      name +
      '">' +
      values.map((x) => "<option>" + x + "</option>").join("") +
      "</select>"
    );
  }
  function setup() {
    view.innerHTML = `<form class="columns study-setup">
 <div class="study-start"><span><b id="total"></b> expressions selected</span><button type="submit" class="btn primary">Start review</button></div>
 <section class="picker"><h2>Choose your sets</h2>
 ${sortControl()}
 <label><input type="checkbox" id="all">Select all</label>
 <div id="set-list">${decks.map((d) => `<div class="line"><label><input type="checkbox" name="sets" value="${d.id}" ${deckId === d.id || weak ? "checked" : ""}>${label(d.id)}<small>Uploaded ${uploadTime(d.imported)}</small></label>${d.entries.length}</div>`).join("") || "<p>Create a set in your library or import documents in Settings.</p>"}</div></section>
 <details class="session-settings"><summary>Session options</summary>${resume ? "<p>Sequential review continues after your latest rated card. At the end of a set, a new pass begins.</p>" : ""}

 <label>Review${options("filter", ["All", "Unmastered", "Favorites", "Weak"])}</label>
 <label>Show${options("direction", ["Expression first", "Meaning first"])}</label>
 <label>Order<select name="order"><option value="seq">Sequential</option><option value="random">Random</option></select></label>

 </details></form>`;
    const form = $("form", view),
      all = $("#all", form),
      checks = [...form.querySelectorAll("[name=sets]")];
    $(".session-settings",form).open=matchMedia("(min-width: 700px)").matches || !!resume;
    const rows = new Map(
      checks.map((c) => [Number(c.value), c.closest(".line")]),
    );
    function reorder() {
      const list = $("#set-list", form);
      for (const deck of sortedSets(decks)) list.append(rows.get(deck.id));
    }
    bindSort(view, reorder);
    reorder();
    if (weak) form.elements.filter.value = "Weak";
    function update() {
      const selected = checks.filter((c) => c.checked);
      all.checked = !!checks.length && checks.length === selected.length;
      all.indeterminate = !!selected.length && !all.checked;
      $("#total", form).textContent = decks.reduce(
        (n, d, i) => n + (checks[i].checked ? d.entries.length : 0),
        0,
      );
      $("button", form).disabled = !selected.length;
      form.elements.order.options[0].textContent =
        form.elements.filter.value === "Weak"
          ? "Priority by due date"
          : "Sequential";
    }
    all.onchange = () => checks.forEach((c) => (c.checked = all.checked));
    form.onchange = update;
    update();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (locked) return;
      locked = true;
      const fields = new FormData(form);
      const params = {
        sets: fields.getAll("sets").map(Number),
        filter: fields.get("filter"),
        direction: fields.get("direction"),
        random: fields.get("order") === "random",
      };
      reverse = params.direction === "Meaning first";
      try {
        const result = await api("cards", params);
        if (!view.isConnected) return;
        {
          const next = result.findIndex((e) => e.id === resume) + 1;
          cards =
            resume && !params.random && next < result.length
              ? result.slice(next)
              : result;
        }
        window.scrollTo(0,0);
        show();
      } catch (e) {
        notify(e.message);
      } finally {
        locked = false;
      }
    };
  }
  function show() {
    const n = cards.length;
    const e = cards[index];
    view.innerHTML = `<div class="session"><div class="line"><b>Card ${index + 1} of ${n}</b>${label(e.setId)}</div>${bar(pct(index + 1, n))}
 ${card(e,n)}</div>`;
  }
  function card(e, n) {
    const face = (meaning) =>
      "<small>" +
      (meaning ? "Meaning" : "Expression") +
      "</small>" +
      '<b class="face-text '+(meaning?"definition":"expression")+'">'+html(meaning ? e.meaning : e.expression)+"</b>";
    return `<div class="card-window"><button class="flip" data-action="flip"><span>${face(reverse)}</span><span aria-hidden="true">${face(!reverse)}</span></button></div>
 <div class="center row">${button(icon("arrow-left") + " Previous", "prev", "", "btn", index === 0)}${button("Reveal answer", "flip", "", "btn primary")}${button((index === n - 1 ? "Finish" : "Next") + icon("arrow-right"), "next")}</div>
 <div class="row study-tools"><button class="btn" data-action="favorite" aria-pressed="${e.favorite}">${icon("star",22,e.favorite?"gold":"none")} Favorite</button>${button(icon("shuffle",16)+" Shuffle remaining","shuffle")}</div>
 <div class="center row ratings">${ratings.map((r,j)=>'<button class="btn outline" data-action="rate" data-id="'+j+'" aria-pressed="'+(r===e.progress.status)+'"><span class="shortcut">'+(j+1)+' &middot; </span>'+html(r)+'</button>').join("")}</div><p class="study-hint"><span>Space to flip · ← → to navigate · 1–3 to rate</span><span>Tap to flip · Swipe left for next, right for previous</span></p>`;
  }
  function summary() {
    done=true;
    view.innerHTML = `<section><h2>Session complete</h2><h1>${seen.size} reviewed</h1>${ratings.map((r) => "<p>" + r + ": " + [...seen.values()].filter((x) => x === r).length + "</p>").join("")}<p>Skipped: ${cards.length - seen.size}</p>${button("New review", "review")}</section>`;
  }
  async function move(to) {
    if (to < 0) return;
    if (to >= cards.length) {
      summary();
      await ctx.refresh();
      return;
    }
    const old=$(".flip",view);
    const direction=to>index?1:-1;
    index = to;
    show();
    if(!old || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const card=$(".flip",view);
    const frame=card.parentElement;
    old.inert=true;
    old.classList.add("departing");
    frame.append(old);
    const timing={duration:240,easing:"ease-out",fill:"forwards"};
    const exit=old.animate([{translate:"0"},{translate:(-direction*105)+"%"}],timing);
    card.animate([{translate:(direction*105)+"%"},{translate:"0"}],timing);
    await exit.finished.catch(()=>{});
    old.remove();
  }
  async function action(a, id) {
    if (locked) return;
    locked = true;
    try {
      const e = cards[index];
      switch (a) {
        case "flip": {
          const flip = $(".flip", view),
            back = flip.classList.toggle("turned");
          flip.firstElementChild.setAttribute("aria-hidden", String(back));
          flip.lastElementChild.setAttribute("aria-hidden", String(!back));
          $(".btn[data-action=flip]", view).textContent = back
            ? "Flip back"
            : "Reveal answer";
          break;
        }
        case "favorite": {
          await api("entries/" + e.id, { favorite: !e.favorite });
          e.favorite = !e.favorite;
          $("[data-action=favorite]",view).setAttribute("aria-pressed",String(e.favorite));
          $("[data-action=favorite]", view).innerHTML =
            icon("star", 24, e.favorite ? "gold" : "none") + " Favorite";
          break;
        }
        case "shuffle":
          cards = shuffle(cards, index);
          show();
          break;
        case "prev":
          await move(index - 1);
          break;
        case "next":
          await move(index + 1);
          break;
        case "rate":
          await api("entries/" + e.id + "/review", { status: ratings[id] });
          e.progress.status=ratings[id];
          seen.set(e.id, ratings[id]);
          await move(index + 1);
          break;
      }
    } finally {
      locked = false;
    }
  }
  {
    let gesture;
    view.addEventListener("touchstart",event=>{
      const card=event.target.closest(".flip");
      const touch=event.touches[0];
      gesture=card && event.touches.length===1 ?
        {card,x:touch.clientX,y:touch.clientY}:null;
    },{passive:true});
    view.addEventListener("touchcancel",()=>{gesture=null});
    view.addEventListener("touchend",event=>{
      const start=gesture;
      gesture=null;
      if(!start || !start.card.isConnected || event.touches.length) return;
      const end=event.changedTouches[0], dx=end.clientX-start.x, dy=end.clientY-start.y;
      if(event.cancelable && Math.hypot(dx,dy)<10){
        event.preventDefault();
        action("flip").catch(e=>notify(e.message));
        return;
      }
      if(Math.abs(dx)<45 || Math.abs(dx)<1.5*Math.abs(dy))return;
      if(event.cancelable)event.preventDefault();
      if(dx>0 && !index || dx<0 && index===cards.length-1)return;
      action(dx<0?"next":"prev").catch(e=>notify(e.message));
    },{passive:false});
  }
  setup();
  return {
    action,
    key(event) {
      if (
        done ||
        !cards.length ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      )
        return;
      const key = event.key,
        a = {
          " ": "flip",
          ArrowLeft: "prev",
          ArrowRight: "next",
          1: "rate",
          2: "rate",
          3: "rate",
        }[key];
      if (a) {
        event.preventDefault();
        action(a, Number(key) - 1).catch((e) => notify(e.message));
      }
    },
  };
}
