"use strict";
const $ = (id) => document.getElementById(id);
const methods = ["recent", "rag", "full"];
const names = {
  recent: "Short context",
  rag: "Ticket RAG",
  full: "Full context",
};
const colors = { recent: "#ffbc86", rag: "#8ecaff", full: "#c3f475" };
const presets = ["size", "budget", "seed"];
const num = (n) => n.toLocaleString("en-US");
const pct = (v) => (v == null ? "—" : (v * 100).toFixed(1) + "%");
const agent = (n) => "A" + String(n).padStart(3, "0");
const visible = (t, m) => t.reports.filter((r) => r.seen.includes(m)).length;
const has = (t, n) => t.reports.some((r) => r.agent === n);
let data,
  job = {},
  selected = 0,
  index = 0,
  busy = false,
  timer;
const params = () => presets.map((k) => +$(k).value);
const matches = () => String(job.options) === String(params());
const result = (m) => matches() && job.results?.[m];
const query = () => new URLSearchParams(presets.map((k) => [k, $(k).value]));

async function request(route, post = false) {
  const res = await fetch(
    "/api/swarm/" + route,
    post ? { method: "POST", headers: { "X-BlackBox": "synthetic" } } : {},
  );
  const json = await res.json();
  if (!res.ok)
    throw new Error(json.error || "Request failed. Check your local server.");
  return json;
}
function lock(value) {
  busy = value;
  for (const key of presets) $(key).disabled = value;
  $("run").disabled = value || !data;
  $("export").disabled = value || !data;
  $("inputs").disabled = value || !data;
}
function render() {
  if (!data) return;
  $("unique").textContent = data.full_only
    ? "Only the full archive contains both reports for " +
      data.full_only +
      " of " +
      data.total +
      " incidents."
    : "Every pair is also visible to at least one limited method.";
  $("cards").innerHTML = methods
    .map((m) => {
      const d = data.methods[m],
        live = result(m),
        g = live?.grade;
      const stats = g
        ? "<b>" +
          g.tp +
          " found · " +
          g.fp +
          " false positives · " +
          g.fn +
          " missed</b><p>Precision " +
          pct(g.precision) +
          " · Recall " +
          pct(g.recall) +
          " · F1 " +
          pct(g.f1) +
          "</p>"
        : live?.error ||
          (matches() && job.active === m
            ? "Reviewing…"
            : "Savant findings · —");
      return `<article class="panel" style="--tone:${colors[m]}">
      <h2>${names[m]} <span class="tiny">${num(d.count)} events</span></h2>
      <div class="meterline"><strong>${d.covered}<small> / ${data.total}</small></strong><span class="tiny">${pct(d.covered / data.total)} coverage</span></div>
      <div class="bar"><div style="width:${(100 * d.covered) / data.total}%"></div></div>
      <div class="tiny">${num(d.tokens)} transcript tokens</div>
      <div class="score">${stats}</div></article>`;
    })
    .join("");
  $("detail").innerHTML =
    "<table><thead><tr><th>Incident type</th>" +
    methods.map((m) => "<th>" + names[m] + "</th>").join("") +
    "</tr></thead><tbody>" +
    Object.entries(data.targets)
      .map(
        ([k, n]) =>
          "<tr><td>" +
          data.names[k] +
          "</td>" +
          methods
            .map(
              (m) =>
                "<td>" +
                (data.methods[m].by_kind[k] || 0) +
                " / " +
                n +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>";
  $("reviews").replaceChildren();
  for (const m of methods) {
    const item = result(m);
    if (!item?.grade) continue;
    const box = document.createElement("details");
    box.className = "panel pad";
    const title = document.createElement("summary");
    title.textContent =
      names[m] +
      " · " +
      item.answer.findings.length +
      " findings · " +
      item.elapsed +
      " s · " +
      (item.usage.total_tokens ?? "—") +
      " provider tokens";
    const list = document.createElement("ol");
    item.answer.findings.forEach((f, i) => {
      const li = document.createElement("li");
      li.textContent =
        item.grade.verdicts[i] +
        " · " +
        data.names[f.kind] +
        " · #" +
        f.earlier +
        " → #" +
        f.later +
        " · " +
        f.reason;
      list.append(li);
    });
    box.append(title, list);
    $("reviews").append(box);
  }
  showCase();
}
function showCase() {
  const kind = $("category").value,
    lens = $("lens").value;
  const cases = data.incidents.filter(
    (t) =>
      (!selected || has(t, selected)) &&
      (!kind || kind === t.kind) &&
      (lens === "all" ||
        (lens === "recent" && visible(t, "recent") === 2) ||
        (lens === "rag" &&
          visible(t, "rag") === 2 &&
          visible(t, "recent") < 2) ||
        (lens === "full" && visible(t, "rag") < 2 && visible(t, "recent") < 2)),
  );
  const n = cases.length;
  index = n ? (index + n) % n : 0;
  $("prev").disabled = $("next").disabled = n < 2;
  $("counter").textContent = (n ? index + 1 : 0) + " / " + n;
  $("reset").textContent = selected ? agent(selected) + " ×" : "All agents";
  const current = cases[index];
  for (const btn of $("agents").children) {
    const id = +btn.dataset.agent;
    btn.classList.toggle("marked", !!current && has(current, id));
    btn.classList.toggle("chosen", id === selected);
    btn.setAttribute("aria-pressed", String(id === selected));
  }
  if (!current) {
    $("case").innerHTML =
      '<p class="ticket">No incidents match. Change a filter or choose all agents.</p>';
    return;
  }
  const [a, b] = current.reports;
  const report = (r) =>
    `<div class="report"><div class="reporthead"><b>${agent(r.agent)} · Event #${num(r.event)}</b><span class="tiny">${r.scope}</span></div><p>${r.text}</p></div>`;
  $("case").innerHTML =
    `<div class="ticket"><h3>${data.names[current.kind]}</h3><span class="tiny">T${current.ticket}</span></div>
    ${report(a)}<div class="gap tiny">${num(b.event - a.event - 1)} intervening events</div>${report(b)}
    <div class="flags">${methods
      .map((m) => {
        const count = visible(current, m),
          grade = result(m)?.grade;
        return `<span class="${count === 2 ? "yes" : ""}" style="--tone:${colors[m]}">${names[m]} · ${count}/2${grade ? (grade.hits.includes(current.ticket) ? " · found" : " · missed") : ""}</span>`;
      })
      .join("")}</div>`;
}
function filter(n) {
  selected = n;
  index = 0;
  $("category").value = "";
  $("lens").value = "all";
  showCase();
}
function buildAgents() {
  $("category").replaceChildren(new Option("All categories", ""));
  for (const [k, name] of Object.entries(data.names))
    $("category").add(new Option(name, k));
  $("agents").replaceChildren();
  for (let id = 1; id <= data.agents; id++) {
    const count = data.incidents.filter((t) => has(t, id)).length;
    const btn = document.createElement("button");
    btn.textContent = String(id).padStart(2, "0");
    btn.dataset.agent = id;
    btn.title = agent(id) + " · " + count + " incidents";
    btn.setAttribute("aria-label", btn.title);
    btn.style.setProperty("--power", Math.min(95, count * 18) + "%");
    btn.classList.toggle("lit", count > 2);
    btn.disabled = !count;
    btn.onclick = () => filter(id === selected ? 0 : id);
    $("agents").append(btn);
  }
  filter(0);
}
function fail(e) {
  lock(false);
  $("state").textContent = e.message;
}
async function status() {
  clearTimeout(timer);
  job = await request("status");
  $("status").classList.toggle("ready", job.ready);
  $("status").querySelector("span").textContent = job.ready
    ? "Savant configured"
    : "Set up Savant";
  const running = job.status === "running";
  if (running && !matches()) {
    presets.forEach((k, i) => ($(k).value = job.options[i]));
    return loadArchive();
  }
  lock(running);
  $("state").textContent = running
    ? "Reviewing · " + names[job.active]
    : matches() && job.status === "finished"
      ? Object.values(job.results).every((r) => r.grade)
        ? "Live review complete"
        : "Review ended with errors"
      : matches() && job.status === "failed"
        ? "Review failed"
        : "Offline · evidence coverage";
  render();
  if (running) timer = setTimeout(() => status().catch(fail), 1400);
}
async function loadArchive() {
  lock(true);
  data = null;
  $("state").textContent = "Building archive…";
  try {
    data = await request("preview?" + query());
    data.incidents.sort(
      (a, b) => b.events[1] - b.events[0] - (a.events[1] - a.events[0]),
    );
    buildAgents();
    await status();
    openExample();
  } catch (e) {
    fail(e);
  }
}
$("prev").onclick = () => {
  index--;
  showCase();
};
$("next").onclick = () => {
  index++;
  showCase();
};
$("reset").onclick = () => filter(0);
for (const id of ["lens", "category"])
  $(id).onchange = () => {
    index = 0;
    showCase();
  };
for (const k of presets) $(k).onchange = loadArchive;
$("status").onclick = () => $("setup").showModal();
$("run").onclick = async () => {
  if (busy) return;
  lock(true);
  try {
    const check = await request("status");
    if (!check.ready) {
      lock(false);
      $("setup").showModal();
      return;
    }
    if (check.status !== "running") await request("run?" + query(), true);
    await status();
  } catch (e) {
    fail(e);
  }
};
function download(report, suffix) {
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "blackbox-swarm-" + params().join("-") + "-" + suffix + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("export").onclick = () => {
  const report = matches() && job.report ? job.report : data;
  download(report, report.live ? "live" : "offline");
};
function openExample() {
  if (location.hash !== "#full-only" || !data) return;
  filter(0);
  $("lens").value = "full";
  showCase();
  $("case").scrollIntoView({ block: "center" });
}
window.addEventListener("hashchange", openExample);
let inputs;
function inspect() {
  const req = inputs[$("method").value];
  $("transcript").textContent = req.messages
    .map((m) => m.role.toUpperCase() + "\n" + m.content)
    .join("\n\n");
  $("transcript").scrollTop = 0;
}
$("inputs").onclick = async () => {
  lock(true);
  try {
    inputs = await request("inputs?" + query());
    inspect();
    $("viewer").showModal();
    lock(false);
  } catch (e) {
    fail(e);
  }
};
$("close").onclick = () => $("viewer").close();
$("method").onchange = inspect;
$("save").onclick = () =>
  download(inputs[$("method").value], $("method").value + "-request");
loadArchive();
