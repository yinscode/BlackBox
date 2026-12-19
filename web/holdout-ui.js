"use strict";
(() => {
  const names = {
    recent: "Short context",
    rag: "Ticket RAG",
    full: "Full Savant",
    snap: "Savant + Snap",
  };
  function render() {
    const seed = document.getElementById("holdoutSeed").value;
    const data = HOLDOUT.filter(
      (r) => seed === "all" || String(r.seed) === seed,
    );
    const totals = Object.keys(names).map((method) => {
      const rows = data.filter((r) => r.method === method);
      return {
        method,
        tp: rows.reduce((s, r) => s + r.tp, 0),
        fp: rows.reduce((s, r) => s + r.fp, 0),
        elapsed: rows.reduce((s, r) => s + r.elapsed, 0),
        total: rows.length * 90,
      };
    });
    document.getElementById("holdoutTable").innerHTML =
      '<div class="metricRow mono"><span>Method</span><span>Correct</span><span>False</span><span>Precision</span><span>Recall</span></div>' +
      totals
        .map(
          (r) =>
            '<div class="metricRow"><span>' +
            names[r.method] +
            "</span><span>" +
            r.tp +
            "</span><span>" +
            r.fp +
            "</span><span>" +
            pct(r.tp / (r.tp + r.fp)) +
            "</span><span>" +
            pct(r.tp / r.total) +
            "</span></div>",
        )
        .join("");
    const full = totals[2],
      snap = totals[3],
      lost = full.tp - snap.tp,
      missing = full.total - full.tp;
    document.getElementById("recallTradeoff").innerHTML =
      "<h2>" +
      lost +
      " correct findings sent to review</h2><p>Recall falls from " +
      pct(full.tp / full.total) +
      " to " +
      pct(snap.tp / snap.total) +
      " at the fixed 50% cutoff. Full Savant made " +
      full.fp +
      " false claims.</p>";
    document.getElementById("retention").innerHTML = [
      [snap.tp, "retained"],
      [lost, "flagged"],
      [missing, "missing"],
    ]
      .map(
        ([n, cls]) =>
          '<span class="' +
          cls +
          '" style="flex:' +
          n +
          '" title="' +
          n +
          " " +
          cls +
          '">' +
          n +
          "</span>",
      )
      .join("");
    document.getElementById("holdoutTiming").textContent =
      "Measured Savant full reviews " +
      full.elapsed.toFixed(2) +
      " s combined · Snap verification " +
      snap.elapsed.toFixed(3) +
      " s additional.";
  }
  document.getElementById("holdoutSeed").onchange = render;
  render();
})();
