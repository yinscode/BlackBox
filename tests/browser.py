"""Offline integration check on Chrome using only fictional file contents and a mocked API."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import threading
from unittest.mock import Mock, patch

from playwright.sync_api import sync_playwright

import server

marker = "FICTIONAL_PRIVATE_MARKER"


def transcript(name, events):
    return {
        "name": name + ".jsonl",
        "mimeType": "application/x-ndjson",
        "buffer": "\n".join(map(json.dumps, events)).encode(),
    }


files = [
    transcript(
        "a",
        [
            {
                "type": "assistant",
                "message": {
                    "content": [
                        {"type": "thinking", "thinking": "HIDDEN_REASONING"},
                        {
                            "type": "text",
                            "text": "Implemented thumbnail caching. " + marker,
                        },
                    ]
                },
            },
            {"type": "system", "subtype": "compact_boundary"},
            {
                "type": "user",
                "isCompactSummary": True,
                "message": {"content": "Layout experiment"},
            },
        ],
    ),
    transcript(
        "b",
        [
            {
                "type": "response_item",
                "payload": {
                    "type": "message",
                    "role": "user",
                    "content": [{"type": "input_text", "text": "Check the benchmark."}],
                },
            },
            {
                "type": "response_item",
                "payload": {"type": "reasoning", "content": "HIDDEN_REASONING"},
            },
        ],
    ),
    transcript(
        "c",
        [
            {
                "type": "PLANNER_RESPONSE",
                "content": "Build thumbnail caching from scratch.",
                "thinking": "HIDDEN_REASONING",
            }
        ],
    ),
]
s = server.ThreadingHTTPServer(("127.0.0.1", 0), server.App)
url = "http://127.0.0.1:" + str(s.server_port)
threading.Thread(target=s.serve_forever, daemon=True).start()
fake = Mock(status_code=200)
fake.json.return_value = {
    "choices": [
        {
            "message": {
                "content": json.dumps(
                    {
                        "decision": "revise",
                        "review": "Fictional test answer",
                        "citations": [6009],
                    }
                )
            }
        }
    ]
}
with (
    patch("server.api_key", return_value="fixture"),
    patch("benchmark.api_key", return_value="fixture"),
    patch("benchmark.requests.Session.post", return_value=fake) as send,
    sync_playwright() as pw,
):
    b = pw.chromium.launch(channel="chrome", headless=True)
    p = b.new_page(viewport={"width": 1280, "height": 950})
    errors = []
    calls = []
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.goto(url + "/local", wait_until="networkidle")
    p.on("request", lambda r: calls.append(r.url))
    p.set_input_files("#logs", files)
    p.wait_for_selector(".lead")
    assert not calls, calls
    assert marker in p.locator("#history").text_content()
    assert "HIDDEN_REASONING" not in p.locator("body").text_content()
    assert p.locator(".record").count() == 5
    p.fill("#search", "thumbnail")
    assert p.locator(".record").count() == 2
    p.click("#clear")
    assert marker not in p.locator("body").text_content()
    assert not calls, calls
    p.goto(url)
    p.wait_for_selector("#tracks canvas")
    p.click("#timeline .event:nth-child(3)")
    assert "R17" in p.locator("#inspect").text_content()
    p.click("#timeline .event:nth-child(4)")
    assert "50 s" in p.locator("#inspect").text_content()
    p.click("#go")
    p.wait_for_selector("#compare article")
    p.locator(".preview").first.click()
    assert "work order" in p.locator("#sent").text_content()
    p.click("#more-page")
    assert p.locator("#range").text_content().startswith("41")
    p.click("#close-preview")
    p.click("#go")
    p.wait_for_selector("text=Fictional test answer", timeout=15000)
    assert send.call_count == 3
    assert all(marker not in json.dumps(c.kwargs["json"]) for c in send.call_args_list)
    p.locator(".refs button").first.click()
    assert p.locator("#seek").input_value() == "6009"
    with patch("server.api_key", return_value=""):
        p.goto(url + "/swarm#full-only", wait_until="networkidle")
        assert "T76590" in p.locator("#case").inner_text()
        p.click("#run")
        p.locator("#setup").wait_for(state="visible", timeout=5000)
        p.keyboard.press("Escape")
        assert send.call_count == 3
    p.goto(url + "/swarm", wait_until="networkidle")
    assert p.locator("#agents button").count() == 100
    assert "39 of 90" in p.locator("#unique").inner_text()
    p.select_option("#lens", "full")
    assert "T76590" in p.locator("#case").inner_text()
    assert "1 / 39" in p.locator("#counter").inner_text()
    p.click("#next")
    p.click('#agents [data-agent="69"]')
    assert "A069" in p.locator("#case").inner_text()
    p.click("#reset")
    p.click("#inputs")
    p.select_option("#method", "full")
    assert "[6000]" in p.locator("#transcript").inner_text()
    p.click("#close")
    p.select_option("#size", "1000")
    p.wait_for_selector("text=Every pair is also visible", timeout=5000)
    fake.json.return_value = {
        "choices": [
            {
                "message": {
                    "content": json.dumps(
                        {
                            "findings": [
                                {
                                    "kind": "api",
                                    "earlier": 1,
                                    "later": 2,
                                    "reason": "<img src=x>",
                                }
                            ]
                        }
                    )
                }
            }
        ]
    }
    p.click("#run")
    p.wait_for_selector("text=Live review complete", timeout=8000)
    assert send.call_count == 6
    assert all(marker not in json.dumps(c.kwargs["json"]) for c in send.call_args_list)
    assert p.locator("#reviews details").count() == 3
    assert p.locator("#reviews img").count() == 0
    with p.expect_download() as download:
        p.click("#export")
    assert json.loads(download.value.path().read_text())["live"]
    p.set_viewport_size({"width": 390, "height": 844})
    for route in ("/#replay", "/#benchmark", "/local", "/swarm"):
        p.goto(url + route, wait_until="networkidle")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), route
    assert not errors, errors
    b.close()
s.shutdown()
s.server_close()
print(
    "Passed: browser-only review, no transcript requests, navigation, mock Savant, swarm inspector and export, mobile layout."
)
