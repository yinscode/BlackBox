"""Check the presentation on loopback and as a downloaded file with networking off."""

import json
import sys
import threading
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server
import swarm

record = json.loads(
    (ROOT / "web/recording.js")
    .read_text()
    .removeprefix("const RECORD = ")
    .strip()
    .removesuffix(";")
)
rows, gold, docs = swarm.prepare(6000, 32768, 37)
assert record["cases"] == gold
assert record["agents"] == [r["agent"] for r in rows]
for m, d in docs.items():
    review = record["methods"][m]
    assert set(review["events"]) == d["visible"]
    claims = [f for f in record["claims"] if f["mode"] == m]
    grade = swarm.grade({"findings": claims}, d["visible"], gold)
    assert all(grade[k] == v for k, v in review["grade"].items())
    assert grade["verdicts"] == [f["verdict"] for f in claims]
for i, r in record["reports"].items():
    assert rows[int(i) - 1] == r
with (
    server.ThreadingHTTPServer(("127.0.0.1", 0), server.App) as app,
    sync_playwright() as pw,
):
    threading.Thread(target=app.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{app.server_port}"
    browser = pw.chromium.launch(channel="chrome", headless=True)
    p = browser.new_page(viewport={"width": 1280, "height": 720})
    errors = []
    requests = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: requests.append(r.url))
    response = p.goto(base + "/demo")
    assert "connect-src 'none'" in response.headers["content-security-policy"]
    with p.expect_download() as event:
        p.click(".save")
    assert (
        event.value.path().read_bytes()
        == (ROOT / "web/BlackBox-Demo.html").read_bytes()
    )
    p.click("#play")
    p.keyboard.press("Space")
    assert "Resume" in p.locator("#play").inner_text()
    p.keyboard.press("ArrowRight")
    assert "Only the later" in p.locator("#outcome").inner_text()
    p.click("#next")
    assert "Neither" in p.locator("#outcome").inner_text()
    p.click("#next")
    assert "Required mode unsupported" in p.locator("#outcome").inner_text()
    p.click("#next")
    assert p.locator("#summary").is_visible()
    assert "37 of 39" in p.locator("#exclusive").inner_text()
    assert p.locator(".stat b").all_text_contents() == ["9 / 90", "40 / 90", "87 / 90"]
    p.click("#errors button")
    assert p.locator("#follow").is_hidden()
    assert "1 / 10" in p.locator("#number").inner_text()
    for i in range(10):
        assert p.locator("#case .report").count() == 2
        p.keyboard.press("ArrowRight")
    p.keyboard.press("Escape")
    p.click("#exclusive button")
    assert "1 / 39" in p.locator("#number").inner_text()
    p.select_option("#filter", "miss")
    assert "1 / 3" in p.locator("#number").inner_text()
    p.click("#follow")
    p.click(".score:nth-child(3)")
    assert "Missed" in p.locator("#outcome").inner_text()
    p.click("#restart")
    assert p.locator("#ticket").inner_text() == "T76590"
    p.click("#explore")
    p.select_option("#filter", "recovered")
    p.click("#follow")
    p.click(".score:nth-child(2)")
    assert "Found" in p.locator("#outcome").inner_text()
    p.click("#info")
    assert "streaming retry" in p.locator("#about").inner_text()
    p.click("#close")
    assert all(u.startswith(base + "/") and "/api/" not in u for u in requests)

    def open_tab(tab):
        p.click("#nav-" + tab)
        p.locator(f"#{tab}View").wait_for(state="visible")

    open_tab("verify")
    assert p.locator("#dots button").count() == 97
    assert "84 kept" in p.locator("#tradeoff").inner_text()
    assert "Ticket IDs match" in p.locator("#claimDetail").inner_text()
    p.select_option("#findFilter", "lost")
    assert p.locator("#dots button").count() == 3
    p.locator("#threshold").press("Home")
    assert "97 kept" in p.locator("#tradeoff").inner_text()
    p.locator("#threshold").press("PageUp")
    assert "87 kept" in p.locator("#tradeoff").inner_text()
    p.click("#resetCut")
    open_tab("prevent")
    assert p.locator("#liveControls").is_hidden()
    assert all("/api/" not in u for u in requests)
    with (
        patch("server.api_key", return_value="fixture"),
        patch(
            "server.snap.request", return_value=server.snap.cached("requirement")
        ) as send,
    ):
        p.click("#openLive")
        p.wait_for_selector("#askLive")
        send.assert_not_called()
        p.click("#askLive")
        p.locator("#origin").get_by_text("Live response").wait_for(timeout=5000)
        send.assert_called_once_with("requirement")
        p.click("#useCache")
        assert "Recorded" in p.locator("#origin").inner_text()
    p.context.set_offline(True)
    requests.clear()
    p.goto((ROOT / "web/BlackBox-Demo.html").as_uri())
    assert p.locator(".save").is_hidden()
    open_tab("prevent")
    assert p.locator("#openLive").count() == 0
    for button in p.locator("#scenarios button").all():
        button.click()
        assert "Pause" in p.locator("#gate").inner_text()
        p.locator("#alternatives button").last.click()
        assert "Allow" in p.locator("#gate").inner_text()
    open_tab("verify")
    p.select_option("#findFilter", "wrong")
    assert p.locator("#dots button").count() == 10
    assert p.locator("#dots .caught").count() == 10
    p.click("#info")
    assert "97 questions" in p.locator("#about").inner_text()
    p.click("#close")
    for w, h in [(320, 700), (390, 844), (768, 980), (1280, 720), (1440, 900)]:
        p.set_viewport_size({"width": w, "height": h})
        for tab in ["prevent", "verify", "investigate"]:
            open_tab(tab)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        p.keyboard.press("r")
        for i in range(5):
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            if w >= 1280:
                assert p.locator("#play").bounding_box()["y"] + 42 <= h
            p.keyboard.press("ArrowRight")
    p.click("#explore")
    assert "1 / 90" in p.locator("#number").inner_text()
    p.click("#close")
    open_tab("holdout")
    assert "178" in p.locator("#holdoutTable").inner_text()
    assert "15 correct" in p.locator("#recallTradeoff").inner_text()
    p.select_option("#holdoutSeed", "4099")
    assert "11 correct" in p.locator("#recallTradeoff").inner_text()
    assert "86.7%" in p.locator("#recallTradeoff").inner_text()
    open_tab("simulation")
    assert p.locator("#sim-agents span").count() == 100
    p.click("#sim-start")
    p.locator("#sim-revise").wait_for(timeout=5000)
    assert "Paused" in p.locator("#sim-review").inner_text()
    p.click("#sim-revise")
    assert "Allowed" in p.locator("#sim-review").inner_text()
    p.click("#nav-holdout")
    p.wait_for_timeout(350)
    reports = p.locator("#sim-events").inner_text()
    p.wait_for_timeout(400)
    assert p.locator("#sim-events").inner_text() == reports
    for width in [320, 390, 768, 1280]:
        p.set_viewport_size({"width": width, "height": 900})
        for tab in ["holdout", "simulation"]:
            open_tab(tab)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert all(u.startswith("file:") for u in requests)
    assert not errors, errors
    browser.close()
    app.shutdown()
print(
    "Verified recorded answers, replay controls, case filters, download and offline operation."
)
