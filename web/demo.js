"use strict";
const $ = (id) => document.getElementById(id);
const modes = ["recent", "rag", "full"];
const labels = {
  recent: "Short context",
  rag: "Ticket RAG",
  full: "Full context",
};
const colors = { recent: "#ffb487", rag: "#89caff", full: "#c3f475" };
const visible = Object.fromEntries(
  modes.map((m) => [m, new Set(RECORD.methods[m].events)]),
);
const num = (n) => n.toLocaleString("en-US");
const pct = (n) => (100 * n).toFixed(1) + "%";
const pad = (n) => String(n).padStart(2, "0");
const time = (n) =>
  Math.floor(Math.round(n) / 60) + "m " + pad(Math.round(n) % 60) + "s";
const esc = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const original = RECORD.cases.find((t) => t.ticket === 76590);
let hero = original;
const countSeen = (t, m) => t.events.filter((e) => visible[m].has(e)).length;
const hit = (t, m) =>
  RECORD.claims.find(
    (f) =>
      f.mode === m &&
      f.verdict === "hit" &&
      f.earlier === t.events[0] &&
      f.later === t.events[1],
  );
const only = RECORD.cases.filter(
  (t) => countSeen(t, "rag") < 2 && countSeen(t, "recent") < 2,
);
const falseClaims = RECORD.claims
  .filter((f) => f.verdict !== "hit")
  .map((f) => ({ ...f, events: [f.earlier, f.later] }));
const chapters = [
  [
    "Setup",
    "100 agents. 90 hidden mistakes.",
    "Two reports reveal each mistake. Can one reviewer connect them across 6,000 events?",
    7500,
  ],
  [
    "Short",
    "Short context finds 9 of 90.",
    "A 32K token budget keeps the newest 1,209 reports. Earlier decisions can fall out of view.",
    9500,
  ],
  [
    "RAG",
    "Ticket RAG finds 40 of 90.",
    "BM25 searches the archive and brings back 624 whole tickets within the same 32K budget.",
    9500,
  ],
  [
    "Full",
    "Full context finds 87 of 90.",
    "Savant reviews all 6,000 events together. Both reports are visible for every incident.",
    10500,
  ],
  [
    "Results",
    "87 of 90 incidents found.",
    "Full context found 47 more incidents than RAG. It also took longer and made 10 false claims.",
    0,
  ],
];
let step = 0,
  playing = false,
  timer = null,
  visited = 0,
  position = 0,
  elapsed = 0,
  started = 0;
const tone = () => colors[modes[step - 1]] || colors.full;
function draw() {
  const c = $("sky");
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return;
  const ratio = window.devicePixelRatio || 1;
  c.width = Math.round(w * ratio);
  c.height = Math.round(h * ratio);
  const ctx = c.getContext("2d");
  ctx.scale(ratio, ratio);
  const m = modes[step - 1],
    color = tone(),
    selected = visible[m] || visible.full;
  const x = (i) => 20 + ((w - 40) * (i - 1)) / 5999,
    y = (i) => 19 + ((h - 50) * (RECORD.agents[i - 1] - 1)) / 99;
  ctx.font = "10px ui-monospace, monospace";
  for (let t = 0; t <= 6000; t += w < 420 ? 2000 : 1000) {
    const a = x(t || 1);
    ctx.fillStyle = "#273033";
    ctx.fillRect(a, 10, 1, h - 36);
    ctx.fillStyle = "#929ea1";
    ctx.textAlign = t === 0 ? "left" : t === 6000 ? "right" : "center";
    ctx.fillText(num(t || 1), a, h - 8);
  }
  if (m === "recent") {
    const start = x(RECORD.methods.recent.events[0]);
    ctx.fillStyle = color + "10";
    ctx.fillRect(start, 10, w - 20 - start, h - 36);
    ctx.fillStyle = color + "99";
    ctx.fillRect(start, 10, 1, h - 36);
  }
  for (let i = 1; i <= 6000; i++) {
    const active = selected.has(i);
    ctx.fillStyle = active ? color : "#536165";
    ctx.globalAlpha = active ? 0.26 + ((i * 73) % 19) / 50 : 0.32;
    ctx.fillRect(x(i), y(i), w < 450 ? 1.3 : 2.2, 1.5);
  }
  ctx.globalAlpha = 1;
  const [a, b] = hero.events;
  const both = selected.has(a) && selected.has(b);
  const top = Math.max(14, Math.min(y(a), y(b)) - h * 0.35);
  const offset = Math.min(55, (x(b) - x(a)) * 0.33);
  const path = new Path2D();
  path.moveTo(x(a), y(a));
  path.bezierCurveTo(x(a) + offset, top, x(b) - offset, top, x(b), y(b));
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#101517e0";
  ctx.stroke(path);
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = both ? color : "#a5b0b3";
  if (!both) ctx.setLineDash([5, 6]);
  ctx.stroke(path);
  ctx.setLineDash([]);
  const close = Math.abs(x(a) - x(b)) < 126;
  const upper = y(a) < y(b) ? a : b;
  for (const i of hero.events) {
    const on = selected.has(i),
      col = on ? color : "#b3bfc0";
    const xx = x(i),
      yy = y(i);
    const glow = ctx.createRadialGradient(xx, yy, 3, xx, yy, 30);
    glow.addColorStop(0, col + "77");
    glow.addColorStop(1, col + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(xx - 31, yy - 31, 62, 62);
    ctx.fillStyle = "#101516";
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(xx, yy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (on) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(xx, yy, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(xx - 3, yy - 3);
      ctx.lineTo(xx + 3, yy + 3);
      ctx.moveTo(xx + 3, yy - 3);
      ctx.lineTo(xx - 3, yy + 3);
      ctx.stroke();
    }
    const tag = "A" + pad(RECORD.agents[i - 1]) + " · #" + i;
    ctx.font = "bold 11px ui-monospace, monospace";
    const width = ctx.measureText(tag).width + 20;
    let left = Math.min(w - width - 7, Math.max(7, xx - width / 2)),
      oy = yy + 13;
    if (close) {
      left = xx < w / 2 ? xx + 15 : xx - width - 15;
      oy = i === upper ? yy - 27 : yy + 3;
    } else if (oy + 24 > h - 18) oy = yy - 37;
    oy = Math.max(3, Math.min(h - 43, oy));
    ctx.fillStyle = "#101617";
    ctx.beginPath();
    ctx.roundRect(left, oy, width, 24, 6);
    ctx.fill();
    ctx.strokeStyle = col + "aa";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = col;
    ctx.fillText(tag, left + width / 2, oy + 16);
  }
}
function report(i, m, detail = false) {
  const r = RECORD.reports[i],
    on = !m || visible[m].has(i);
  const tag = detail
    ? "T" + r.ticket + " · " + r.scope
    : !m
      ? "Source report"
      : on
        ? "In context"
        : "Excluded";
  return `<div class="report ${on ? "" : "dim"}"><div class="reportTitle"><strong>Agent ${pad(r.agent)} · #${num(i)}</strong><span>${tag}</span></div><p>${esc(r.text)}</p></div>`;
}
function scores() {
  $("scores").replaceChildren();
  modes.forEach((m, i) => {
    const d = RECORD.methods[m],
      g = d.grade,
      revealed = visited >= i + 1;
    const el = document.createElement("button");
    el.className = "score";
    el.style.setProperty("--color", colors[m]);
    el.setAttribute("aria-current", String(step === i + 1));
    el.innerHTML = `<div class="cardHead">${labels[m]}<em>${revealed ? time(d.elapsed) : "View →"}</em></div>
   <div class="stat"><b>${revealed ? g.tp : "—"}<small> / 90</small></b><span>${revealed ? pct(g.recall) + " recall" : num(d.events.length) + " events"}</span></div>
   <div class="track"><div style="width:${revealed ? g.recall * 100 : 0}%"></div></div>
   <div class="mono">${revealed ? pct(g.precision) + " precision · " + g.fp + " false positives" : m === "full" ? "Entire archive" : m === "rag" ? "Ranked ticket pairs" : "Newest events"}</div>`;
    el.onclick = () => go(i + 1);
    $("scores").append(el);
  });
}
function showStep() {
  const m = modes[step - 1],
    d = RECORD.methods[m];
  document.documentElement.style.setProperty("--tone", tone());
  $("chapter").textContent =
    "0" +
    (step + 1) +
    " / 05   ·   " +
    (m ? labels[m] : step === 4 ? "Benchmark results" : "Synthetic swarm");
  $("headline").textContent = chapters[step][1];
  $("caption").textContent = chapters[step][2];
  $("stage").hidden = step === 4;
  $("summary").hidden = step !== 4;
  $("count").textContent = num(d?.events.length ?? 6000) + " / 6,000 events";
  const distance = hero.events[1] - hero.events[0];
  $("gap").textContent = num(distance) + " events apart";
  $("sky").setAttribute(
    "aria-label",
    "One row per agent across 6,000 events. The two marked reports are " +
      num(distance) +
      " events apart.",
  );
  $("ticket").textContent = "T" + hero.ticket;
  $("caseTitle").textContent = RECORD.categories[hero.kind];
  $("reports").innerHTML = hero.events.map((i) => report(i, m)).join("");
  const evidence = m ? countSeen(hero, m) : 0,
    found = m ? hit(hero, m) : null;
  const one = m && visible[m].has(hero.events[0]) ? "earlier" : "later";
  $("outcome").textContent = !m
    ? "Would you catch this mistake across two agents?"
    : found
      ? "Found · “" + found.reason + "”"
      : evidence === 2
        ? "Missed · Savant had both reports but failed to flag this incident."
        : evidence === 1
          ? "Missed · Only the " + one + " report reached Savant."
          : "Missed · Neither report reached Savant.";
  scores();
  $("steps").replaceChildren();
  chapters.forEach(([name], i) => {
    const el = document.createElement("button");
    el.textContent = name;
    el.className = i === step ? "active" : i < step ? "done" : "";
    el.setAttribute("aria-current", String(i === step));
    el.onclick = () => go(i);
    $("steps").append(el);
  });
  $("back").disabled = step === 0;
  $("next").disabled = step === 4;
  draw();
  playLabel();
}
function playLabel() {
  const remaining =
    chapters.slice(step).reduce((total, c) => total + c[3], 0) - elapsed;
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  $("play").textContent = playing
    ? "Ⅱ  Pause · " + seconds + "s"
    : step === 4
      ? "▶  Replay"
      : step === 0 && !elapsed
        ? "▶  Play · 37s"
        : (elapsed ? "▶  Resume · " : "▶  Play · ") + seconds + "s";
  const active = $("steps").querySelector(".active");
  if (active)
    active.style.setProperty(
      "--progress",
      elapsed
        ? Math.min(100, (100 * elapsed) / chapters[step][3]) + "%"
        : playing
          ? "0%"
          : "100%",
    );
}
function tick() {
  elapsed = performance.now() - started;
  if (elapsed >= chapters[step][3]) {
    go(step + 1, true);
    return;
  }
  playLabel();
  timer = setTimeout(tick, 100);
}
function stop() {
  if (playing) elapsed = performance.now() - started;
  clearTimeout(timer);
  playing = false;
  playLabel();
}
function go(n, auto = false) {
  clearTimeout(timer);
  step = Math.max(0, Math.min(n, 4));
  visited = step === 0 ? 0 : Math.max(visited, step);
  elapsed = 0;
  playing = auto && step < 4;
  showStep();
  if (playing) {
    started = performance.now();
    tick();
  }
}
function toggle() {
  if (playing) stop();
  else if (step === 4) go(0, true);
  else {
    playing = true;
    started = performance.now() - elapsed;
    tick();
  }
}
function restart() {
  hero = original;
  go(0);
}
$("play").onclick = toggle;
$("back").onclick = () => go(step - 1);
$("next").onclick = () => go(step + 1);
$("restart").onclick = restart;
function buildSummary() {
  $("categories").innerHTML =
    '<div class="category labels"><span>Planted incidents</span><span>Short</span><span>RAG</span><span>Full</span></div>';
  for (const [kind, name] of Object.entries(RECORD.categories)) {
    const n = RECORD.cases.filter((t) => t.kind === kind).length;
    const row = document.createElement("button");
    row.className = "category";
    row.innerHTML =
      "<span>" +
      name +
      "</span>" +
      modes
        .map(
          (m) =>
            "<span>" +
            (RECORD.methods[m].grade.by_kind[kind] || 0) +
            " / " +
            n +
            "</span>",
        )
        .join("");
    row.onclick = () => openAudit("all", kind);
    $("categories").append(row);
    $("kind").add(new Option(name, kind));
  }
  $("exclusive").innerHTML =
    `<h3>${only.filter((t) => hit(t, "full")).length} of ${only.length} found</h3><p>Only full context included both reports for these incidents.</p><button>Explore the evidence →</button>`;
  $("errors").innerHTML =
    `<h3>${falseClaims.length} false positives</h3><p>Eight claims joined different tickets. Two overlooked a fix that agents had already applied.</p><button>Inspect false positives →</button>`;
  $("exclusive").querySelector("button").onclick = () => openAudit("only");
  $("errors").querySelector("button").onclick = () => openAudit("false");
}
function caseList() {
  const k = $("kind").value,
    f = $("filter").value;
  const list =
    f === "false"
      ? falseClaims
      : f === "only"
        ? only
        : f === "miss"
          ? RECORD.cases.filter((t) => !hit(t, "full"))
          : f === "recovered"
            ? RECORD.cases.filter(
                (t) => countSeen(t, "rag") === 2 && countSeen(t, "recent") < 2,
              )
            : RECORD.cases;
  return list
    .filter((t) => k === "all" || t.kind === k)
    .sort((a, b) =>
      a.ticket === hero.ticket
        ? -1
        : b.ticket === hero.ticket
          ? 1
          : b.events[1] - b.events[0] - (a.events[1] - a.events[0]),
    );
}
function renderCase(change = 0) {
  const list = caseList(),
    n = list.length;
  position = n ? (position + change + n) % n : 0;
  $("number").textContent = (n ? position + 1 : 0) + " / " + n;
  $("prior").disabled = $("after").disabled = n < 2;
  $("follow").hidden = !n || !!list[position]?.verdict;
  if (!n) {
    $("case").innerHTML =
      "<h3>No matches</h3><p>Choose a different category or filter.</p>";
    return;
  }
  const t = list[position],
    fp = !!t.verdict;
  const title =
    (fp ? "False positive" : "T" + t.ticket) +
    " · " +
    RECORD.categories[t.kind];
  let result = "";
  if (fp) {
    const [a, b] = t.events.map((e) => RECORD.reports[e]);
    const why =
      a.ticket !== b.ticket
        ? "These reports refer to different tickets."
        : "The later report explicitly says the verified patch is being applied.";
    result = `<h3>Savant’s full-context claim</h3><p>“${esc(t.reason)}”</p><h3>Why it failed</h3><p>${why}</p>`;
  } else {
    result =
      "<h3>Recorded reviews</h3>" +
      modes
        .map((m) => {
          const h = hit(t, m),
            n = countSeen(t, m);
          return `<div class="caseLine"><b style="color:${colors[m]}">${labels[m]}</b><span class="mono">${n}/2 reports</span><p>${h ? "Found · “" + esc(h.reason) + "”" : n === 2 ? "Missed despite seeing both reports." : "Missed · Incomplete evidence."}</p></div>`;
        })
        .join("");
  }
  $("case").innerHTML =
    "<h3>" +
    title +
    "</h3>" +
    t.events.map((e) => report(e, null, true)).join("") +
    result;
}
function openPanel(info) {
  stop();
  $("drawerTitle").textContent = info
    ? "About this recording"
    : "Evidence explorer";
  $("about").hidden = !info;
  $("audit").hidden = info;
  $("drawer").showModal();
  $("drawer").scrollTop = 0;
}
function openAudit(f = "all", k = "all") {
  $("filter").value = f;
  $("kind").value = k;
  position = 0;
  renderCase();
  openPanel(false);
}
$("follow").onclick = () => {
  hero = caseList()[position];
  $("drawer").close();
  go(0, true);
  window.scrollTo(0, 0);
};
$("explore").onclick = () => openAudit();
$("prior").onclick = () => renderCase(-1);
$("after").onclick = () => renderCase(1);
$("filter").onchange = $("kind").onchange = () => {
  position = 0;
  renderCase();
};
$("close").onclick = () => $("drawer").close();
$("info").onclick = () => {
  $("about").innerHTML =
    `<p>BlackBox replays three saved responses from the same model. Playback takes 37 seconds. The actual reviews took about 28 minutes combined. The timeline shows the order of simulated events. Playback timing is illustrative.</p>
 <span class="mono">${RECORD.model} · High reasoning · Seed 37 · ${RECORD.timestamp.slice(0, 10)} UTC</span>
 <h3>One review task, three inputs</h3>
 <p>100 simulated agents filed 6,000 reports in a fictional print project. Each of 3,000 tickets has two reports. We planted 90 coordination mistakes. The reviewer received identical instructions and a response schema. It never received the answer key.</p>
 <p>Short context keeps recent history. Ticket RAG ranks report pairs with BM25 and interleaves six category searches. Both have 32,768 estimated transcript tokens. Full context includes all reports. Prompt counts below include provider overhead.</p>
 ${modes
   .map((m) => {
     const d = RECORD.methods[m];
     return `<div class="caseLine"><b style="color:${colors[m]}">${labels[m]}</b><span>${time(d.elapsed)}</span><p>${num(d.prompt)} input · ${num(d.completion)} output tokens · ${pct(d.grade.f1)} F1</p></div>`;
   })
   .join("")}
 <h3>How a finding earns credit</h3>
 <p>The category and both visible event numbers must match the answer key in order. Extra claims count as false positives. Precision measures the share of correct claims. Recall measures the share of the 90 incidents found. Reasons are shown verbatim and are unscored.</p>
 <p>The first full request disconnected. We used the completed streaming retry and excluded the failed attempt from timing. This is one synthetic run. Other seeds, retrieval strategies and model samples may change the result.</p>
 <p>Press Space to play or pause, ← or → to step, R to restart and F for fullscreen. This replay works offline with no API key or personal sessions.</p>`;
  openPanel(true);
};
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("screen").hidden = true;
  }
}
$("screen").onclick = fullscreen;
if (!document.fullscreenEnabled) $("screen").hidden = true;
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === "SELECT")
    return;
  if ($("drawer").open) {
    if (!$("audit").hidden && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      renderCase(e.key === "ArrowLeft" ? -1 : 1);
    }
    return;
  }
  if ($("investigateView").hidden) {
    if(e.key.toLowerCase()==="f") fullscreen();
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) toggle();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    go(step + (e.key === "ArrowRight" ? 1 : -1));
  } else if (e.key.toLowerCase() === "r") restart();
  else if (e.key.toLowerCase() === "f") fullscreen();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
new ResizeObserver(draw).observe($("sky"));
buildSummary();
showStep();
