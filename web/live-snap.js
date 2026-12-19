"use strict";
// Loaded only at /snap. No automatic inference and no editable payload.
$("openLive").hidden = true;
$("liveControls").hidden = false;
const liveNote =
  "Sends both synthetic plans and prior reports to SubQ. Usage may apply.";
$("liveStatus").textContent = liveNote;
$("askLive").onclick = async () => {
  const t = scenarios[scenario];
  $("askLive").disabled = true;
  $("liveStatus").textContent = "Checking both plans for T" + t.ticket + "…";
  try {
    const r = await fetch(
      "/api/snap/prevent?kind=" + encodeURIComponent(t.kind),
      { method: "POST", headers: { "X-BlackBox": "synthetic" } },
    );
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Request failed");
    liveResults.set(t.kind, d);
    $("liveStatus").textContent = "T" + t.ticket + " scored. " + liveNote;
    showRisk();
  } catch (e) {
    $("liveStatus").textContent = "Live request failed. " + e.message;
  } finally {
    $("askLive").disabled = false;
  }
};
