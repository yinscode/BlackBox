"use strict";
const scenarios = SNAP.scenarios;
let scenario = 0,
  variant = 0;
const liveResults = new Map();
const claims = RECORD.claims
  .filter((f) => f.mode === "full")
  .map((f, i) => {
    const a = RECORD.reports[f.earlier],
      b = RECORD.reports[f.later];
    return {
      ...f,
      id: i + 1,
      a,
      b,
      correct: f.verdict === "hit",
      same: a.ticket === b.ticket,
      support: SNAP.verify.answers["claim_" + String(i + 1).padStart(3, "0")],
    };
  });
const prob = (p) =>
  p === 0
    ? "0%"
    : p === 1
      ? "100%"
      : p > 0.9999
        ? ">99.99%"
        : p < 0.0001
          ? "<0.01%"
          : (p * 100).toFixed(2) + "%";
const sec = (rec) => rec.elapsed.toFixed(3) + " s";
const activate = (el, active) =>
  el.setAttribute("aria-pressed", String(active));
const modeButtons = ["investigate", "prevent", "verify", "holdout", "simulation"];
function switchTab() {
  const key = location.hash.slice(1),
    tab = modeButtons.includes(key) ? key : "investigate";
  if (tab !== "investigate") stop();
  for (const t of modeButtons) {
    $(t + "View").hidden = t !== tab;
    if (t === tab) $("nav-" + t).setAttribute("aria-current", "page");
    else $("nav-" + t).removeAttribute("aria-current");
  }
  if ($("drawer").open) $("drawer").close();
  if (tab === "investigate") draw();
  window.scrollTo(0, 0);
}
function snapMethod() {
  const isVerify = !$("verifyView").hidden;
  $("about").innerHTML =
    `<p>These decisions come from SubQ Snap 1.3. Each question returns a probability for “yes”. BlackBox sets the routing rules. These model scores have not been calibrated.</p>
 <h3>${isVerify ? "Verify the 97 findings" : "Prevent a proposed mistake"}</h3>
 ${
   isVerify
     ? `<p>One request contained all 6,000 synthetic reports and 97 questions. Each question included the proposed category, Savant’s reason and its two cited reports. The prompt required matching ticket IDs and distinguished using a fix from repeating a diagnosis. These rules reflect known error patterns. The answer key stayed local. The response took ${sec(SNAP.verify)} and used ${num(SNAP.verify.input_tokens)} input tokens.</p>
 <p>Snap estimates whether both reports support the finding on the same ticket. At or above the cutoff we keep the finding. Lower scores go to review. The original cutoff was 50%. Changing it explores the same sample and does not run another benchmark.</p>
 <h3>How to read the scores</h3><p>The ticket rule keeps findings with matching ticket IDs. The Snap row uses Snap scores alone. Precision is the share of retained claims that are correct. Recall is the share of all 90 incidents detected. Review counts assume no human decisions yet.</p>
 <p>A correct claim requires the exact category and ordered event IDs. Eight false findings linked different tickets. Two misread a verified patch being applied. Inspect claim 49 for an example.</p>`
     : `<p>For each of six selected tickets, Snap received the complete synthetic timeline up to, but excluding, the later report. It evaluated two alternatives as separate questions in the same request. The original action is paraphrased as a plan. The second option is a fictional correction.</p>
 <p>A score of 50% or more pauses a proposal for review. Lower scores allow it in this simulation. We show the earlier report from the synthetic record to explain the example. Snap returned a probability, not a written justification.</p>
 <p>These six hand-picked examples illustrate behavior. They do not estimate accuracy on other tasks. The recording works offline. An optional live check on the local server uses the same fixed pair of proposals.</p>`
 }
 <span class="mono">${SNAP.verify.model} · Synthetic inputs only · ${SNAP.verify.timestamp.slice(0, 10)} UTC</span>`;
  openPanel(true);
}
const originalInfo = $("info").onclick;
$("info").onclick = () => {
  if (!$("holdoutView").hidden || !$("simulationView").hidden) {
    $("about").innerHTML = !$("holdoutView").hidden
      ? document.querySelector(".holdoutNotes").innerHTML
      : "<p>100 browser-simulated agents produce illustrative activity. At each pause, the supervisor replays a measured Snap response for one of six development scenarios. Changing the proposal reveals its recorded score. The holdout benchmark uses different synthetic seeds.</p>";
    openPanel(true);
  } else $("investigateView").hidden ? snapMethod() : originalInfo();
};

function showRisk() {
  const t = scenarios[scenario],
    fresh = liveResults.get(t.kind),
    rec = fresh || t.snap;
  const risk = rec.answers["option_" + (variant + 1)],
    pause = risk >= SNAP.threshold;
  $("origin").textContent = fresh ? "Live response" : "Recorded response";
  $("preventCaption").textContent = fresh
    ? "Snap 1.3 · Live decision"
    : "Snap 1.3 · Recorded decisions";
  document.querySelector(".stamp").textContent =
    fresh && !$("preventView").hidden ? "Live response" : "Recorded run";
  $("useCache").hidden = !fresh;
  $("gate").className = pause ? "pauseGate" : "allowGate";
  $("gate").innerHTML =
    `<div class="gateDial" style="--risk:${risk * 360}deg"><div><strong>${esc(prob(risk))}</strong><span>Conflict risk</span></div></div>
 <h2>${pause ? "Pause for review" : "Allow action"}</h2>
 <p>Snap’s score is ${pause ? "at or above" : "below"} the 50% pause threshold.</p>`;
  $("requestStats").textContent =
    num(t.event - 1) +
    " prior reports · " +
    num(rec.input_tokens) +
    " input tokens · " +
    sec(rec);
  [...$("alternatives").children].forEach((btn, i) =>
    activate(btn, i === variant),
  );
}
function showScenario() {
  const t = scenarios[scenario];
  [...$("scenarios").children].forEach((btn, i) =>
    activate(btn, i === scenario),
  );
  $("scenarioTitle").textContent = RECORD.categories[t.kind];
  $("scenarioID").textContent =
    "T" + t.ticket + " · " + RECORD.reports[t.before].scope;
  $("sourceReport").innerHTML = report(t.before, null, true);
  $("sourceReport").querySelector(".reportTitle span").textContent =
    "Earlier report";
  $("eventGap").textContent =
    num(t.event - t.before - 1) + " intervening reports";
  $("actor").textContent =
    "Agent " + pad(t.agent) + " · Proposed action before #" + num(t.event);
  $("alternatives").replaceChildren();
  t.proposals.forEach((s, i) => {
    const btn = document.createElement("button");
    btn.innerHTML = `<span class="radio"></span><span><b>${i ? "Revised plan" : "Original plan"}</b>${esc(s)}</span>`;
    btn.onclick = () => {
      variant = i;
      showRisk();
    };
    $("alternatives").append(btn);
  });
  showRisk();
}
scenarios.forEach((t, i) => {
  const btn = document.createElement("button");
  btn.textContent = t.title;
  btn.onclick = () => {
    scenario = i;
    variant = 0;
    showScenario();
  };
  $("scenarios").append(btn);
});
$("useCache").onclick = () => {
  liveResults.delete(scenarios[scenario].kind);
  showRisk();
};

let threshold = SNAP.threshold;
let selected = 49;
const keep = (f) => f.support >= threshold;
const marking = (f) =>
  keep(f) === f.correct ? (f.correct ? "accepted" : "caught") : "mistake";
function matching() {
  const f = $("findFilter").value;
  return claims.filter(
    (c) =>
      ({
        all: true,
        review: !keep(c),
        wrong: !c.correct,
        lost: c.correct && !keep(c),
        ticket: !c.same,
        kept: keep(c),
      })[f],
  );
}
function drawMetrics() {
  threshold = +$("threshold").value / 100;
  $("cutValue").textContent = $("threshold").value + "%";
  $("verifyCaption").textContent =
    "Snap 1.3 · " +
    (threshold === SNAP.threshold ? "Recorded batch" : "Exploratory cutoff") +
    " · " +
    sec(SNAP.verify);
  $("threshold").style.setProperty("--cut", threshold * 100 + "%");
  const retained = claims.filter(keep),
    tp = retained.filter((f) => f.correct).length;
  const fp = retained.length - tp,
    n = claims.length - retained.length,
    flagged = 10 - fp,
    lost = 87 - tp;
  const metric = (name, g) =>
    `<div class="metricRow"><span>${name}</span><span>${g.tp}</span><span>${g.fp}</span><span>${g.precision == null ? "—" : pct(g.precision)}</span><span>${pct(g.recall)}</span></div>`;
  $("metricTable").innerHTML =
    `<div class="metricRow mono"><span>Filter</span><span>True</span><span>False</span><span>Precision</span><span>Recall</span></div>` +
    metric("Savant only", SNAP.metrics.savant) +
    metric("Ticket ID", SNAP.metrics.ticket) +
    metric("Snap", {
      tp,
      fp,
      precision: retained.length ? tp / retained.length : null,
      recall: tp / 90,
    });
  $("tradeoff").innerHTML =
    `<b>${retained.length} kept · ${n} sent to review</b><p>Flagged ${flagged} of 10 false claims and ${lost} of 87 correct claims.</p>`;
  $("resetCut").disabled = threshold === SNAP.threshold;
  drawClaims();
}
function drawClaims(dir = 0) {
  const filtered = matching(),
    n = filtered.length;
  let index = Math.max(
    0,
    filtered.findIndex((c) => c.id === selected),
  );
  if (n) index = (index + dir + n) % n;
  const f = filtered[index];
  if (f) selected = f.id;
  $("dots").replaceChildren();
  $("earlierClaim").disabled = $("laterClaim").disabled = n < 2;
  $("claimNumber").textContent = (n ? index + 1 : 0) + " / " + n;
  if (!n) {
    $("claimTitle").textContent = "No matches";
    $("claimDetail").textContent = "Try a different cutoff or filter.";
    $("dots").textContent = "No matching claims.";
    return;
  }
  for (const c of filtered) {
    const btn = document.createElement("button");
    btn.className = marking(c);
    btn.dataset.id = c.id;
    btn.title =
      "Claim " +
      c.id +
      " · " +
      RECORD.categories[c.kind] +
      " · " +
      prob(c.support) +
      " support";
    btn.setAttribute("aria-label", btn.title);
    activate(btn, selected === c.id);
    btn.onclick = () => {
      selected = c.id;
      drawClaims();
      $("dots")
        .querySelector("[aria-pressed=true]")
        .focus({ preventScroll: true });
    };
    $("dots").append(btn);
  }
  $("claimTitle").textContent =
    "Claim " + pad(f.id) + " · " + RECORD.categories[f.kind];
  const why = f.correct
    ? "The category and both citations match a planted incident."
    : !f.same
      ? "The reports refer to different tickets."
      : "The later report explicitly says the agent is applying the fix.";
  $("claimDetail").innerHTML =
    `<div class="supportLine"><b>${esc(prob(f.support))} support</b><strong class="${keep(f) ? "yes" : "no"}">${keep(f) ? "Keep" : "Review"}</strong></div>
  <div class="quote"><div class="mono">Savant’s claim</div>“${esc(f.reason)}”</div>
  ${report(f.earlier, null, true)}${report(f.later, null, true)}
  <div class="explanation"><b>${f.correct ? "Correct finding" : "False positive"} · ${f.same ? "Ticket IDs match" : "Ticket IDs differ"}</b><p>${why}</p></div>`;
}

$("threshold").oninput = drawMetrics;
$("resetCut").onclick = () => {
  $("threshold").value = SNAP.threshold * 100;
  drawMetrics();
};
$("findFilter").onchange = () => {
  selected = 0;
  drawClaims();
};
$("earlierClaim").onclick = () => drawClaims(-1);
$("laterClaim").onclick = () => drawClaims(1);
window.addEventListener("hashchange", () => {
  switchTab();
  showRisk();
});
switchTab();
showScenario();
drawMetrics();
