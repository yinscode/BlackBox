(() => {
  "use strict";
  const get = (id) =>
    document.getElementById("sim-" + id) || document.getElementById(id);
  const escapeText = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  let phase = 0,
    reports = 0,
    decisions = 0,
    interval = null,
    busy = false,
    revision = false,
    epoch = 0;
  for (let i = 1; i <= 100; i++) {
    const cell = document.createElement("span");
    cell.textContent = "A" + String(i).padStart(3, "0");
    get("agents").append(cell);
  }
  function log(message) {
    const li = document.createElement("li");
    li.textContent = message;
    get("feed").prepend(li);
  }
  function tick() {
    reports += 17;
    get("events").textContent = reports.toLocaleString() + " reports";
    [...get("agents").children].forEach((c, i) =>
      c.classList.toggle("active", (i + reports) % 11 < 3),
    );
    if (reports % 85 === 0) {
      clearInterval(interval);
      interval = null;
      review(false);
    }
  }
  async function review(revised) {
    const ownEpoch = epoch;
    const scenario = SNAP.scenarios[phase % SNAP.scenarios.length];
    busy = true;
    revision = revised;
    get("start").disabled = true;
    get("live").disabled = true;
    get("ticket").textContent = "T" + scenario.ticket;
    get("review").innerHTML = "<p>Snap is evaluating the proposal…</p>";
    let response = scenario.snap;
    try {
      if (get("live").checked) {
        const res = await fetch("/api/snap/prevent?kind=" + scenario.kind, {
          method: "POST",
          headers: { "X-BlackBox": "synthetic" },
        });
        response = await res.json();
        if (!res.ok) throw new Error(response.error || "Request failed");
      }
      if (epoch !== ownEpoch) return;
      const risk = response.answers[revised ? "option_2" : "option_1"];
      const pause = risk >= 0.5;
      const earlier = RECORD.reports[scenario.before];
      decisions++;
      get("count").textContent = decisions + " decisions";
      get("status").textContent = get("live").checked
        ? "Live Snap response"
        : "Recorded Snap response";
      get("review").innerHTML =
        '<div class="mono">Agent ' +
        scenario.agent +
        " · " +
        (revised ? "Revised plan" : "Original plan") +
        "</div><h3>" +
        escapeText(scenario.title) +
        "</h3><p>" +
        escapeText(scenario.proposals[revised ? 1 : 0]) +
        '</p><div class="simScore">' +
        (100 * risk).toFixed(2) +
        "% conflict risk</div><h2>" +
        (pause ? "Paused for review" : "Allowed in simulation") +
        "</h2><p>" +
        response.elapsed.toFixed(3) +
        ' s measured response time</p><button id="sim-revise">' +
        (revised ? "Show original" : "Revise proposal") +
        '</button><button id="sim-advance" class="primary">Continue swarm →</button>';
      log(
        "T" +
          scenario.ticket +
          " · " +
          (revised ? "revised" : "original") +
          " · " +
          (pause ? "paused" : "allowed") +
          " · " +
          (get("live").checked ? "live" : "recorded"),
      );
      const evidence = document.createElement("p");
      evidence.textContent =
        "Earlier report #" + scenario.before + " · " + earlier.text;
      get("review").insertBefore(evidence, get("revise"));
      get("revise").onclick = () => review(!revision);
      get("advance").onclick = () => {
        phase++;
        begin();
      };
    } catch (error) {
      if (epoch !== ownEpoch) return;
      get("review").replaceChildren();
      const text = document.createElement("p");
      text.textContent = error.message;
      const retry = document.createElement("button");
      retry.textContent = "Retry";
      retry.onclick = () => review(revised);
      get("review").append(text, retry);
      get("status").textContent = "Request failed";
    } finally {
      if (epoch === ownEpoch) {
        busy = false;
        get("start").disabled = false;
        get("live").disabled = false;
      }
    }
  }
  function begin() {
    if (busy || interval) return;
    get("start").textContent = "Pause swarm";
    get("status").textContent = "Simulating activity";
    interval = setInterval(tick, 160);
  }
  get("start").onclick = () => {
    if (interval) {
      clearInterval(interval);
      interval = null;
      get("start").textContent = "Resume swarm";
    } else begin();
  };
  get("reset").onclick = () => {
    epoch++;
    clearInterval(interval);
    interval = null;
    phase = reports = decisions = 0;
    busy = false;
    get("start").disabled = false;
    get("live").disabled = false;
    get("start").textContent = "Start swarm";
    get("feed").replaceChildren();
    get("events").textContent = "0 reports";
    get("count").textContent = "0 decisions";
    get("ticket").textContent = "";
    get("review").textContent =
      "Start the swarm to inspect the next proposed action.";
    get("status").textContent = "Ready";
    [...get("agents").children].forEach((c) => c.classList.remove("active"));
  };

  window.addEventListener("hashchange", () => {
    if (document.getElementById("simulationView")?.hidden) {
      clearInterval(interval);
      interval = null;
      get("start").textContent = "Resume swarm";
    }
  });
})();
