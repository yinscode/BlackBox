"""Package a verified synthetic review for presentation. No API key or network required."""

import argparse
import json
from pathlib import Path

import snap
import swarm

WEB = Path(__file__).resolve().parent / "web"
SOURCE = WEB.parent / ".local" / "swarm-20261218T194153Z-complete.json"
PRESET = (6000, 32768, 37)


def recording():
    report = json.loads(SOURCE.read_text())
    rows, gold, docs = swarm.prepare(*PRESET)
    if (
        report["live"] is not True
        or (report["size"], report["budget"], report["seed"]) != PRESET
        or report["model"] != swarm.MODEL
    ):
        raise ValueError("Unexpected benchmark")
    methods = {}
    claims = []
    for mode, doc in docs.items():
        item = report["methods"][mode]
        grade = swarm.grade(item["answer"], doc["visible"], gold)
        if (
            item["sha256"] != doc["sha256"]
            or grade != item["grade"]
            or item["model"] != swarm.MODEL
            or item["covered"] != doc["covered"]
        ):
            raise ValueError("Recording failed verification")
        methods[mode] = {
            "elapsed": item["elapsed"],
            "prompt": item["usage"]["prompt_tokens"],
            "completion": item["usage"]["completion_tokens"],
            "covered": doc["covered"],
            "events": sorted(doc["visible"]),
            "grade": {
                k: grade[k]
                for k in ("tp", "fp", "precision", "recall", "f1", "by_kind")
            },
        }
        for finding, verdict in zip(
            item["answer"]["findings"], grade["verdicts"], strict=True
        ):
            claims.append(
                dict(
                    mode=mode,
                    verdict=verdict,
                    **{k: finding[k] for k in ("kind", "earlier", "later", "reason")},
                )
            )
    events = {i for t in gold for i in t["events"]}
    events.update(f[k] for f in claims for k in ("earlier", "later"))
    return {
        "model": swarm.MODEL,
        "timestamp": report["timestamp"],
        "agents": [r["agent"] for r in rows],
        "cases": gold,
        "reports": {i: rows[i - 1] for i in sorted(events)},
        "methods": methods,
        "claims": claims,
        "categories": swarm.NAMES,
    }


def build(refresh=False):
    record = WEB / "recording.js"
    if refresh:
        data = json.dumps(recording(), separators=(",", ":")).replace("<", "\\u003c")
        record.write_text("const RECORD = " + data + ";\n")
    cache = json.dumps(snap.demo_data(), separators=(",", ":")).replace("<", "\\u003c")
    (WEB / "snap-data.js").write_text("const SNAP = " + cache + ";\n")
    holdout = (WEB.parent / "results" / "holdout" / "summary.json").read_text()
    (WEB / "holdout-data.js").write_text("const HOLDOUT = " + holdout.strip() + ";\n")
    html = (
        (WEB / "demo.html")
        .read_text()
        .replace('<link rel="icon" href="/icon.svg">', "")
    )
    css = (
        (WEB / "demo.css").read_text()
        + "\n"
        + (WEB / "snap.css").read_text()
        + "\n"
        + (WEB / "simulation.css").read_text()
    )
    scripts = "\n".join(
        (WEB / name).read_text()
        for name in (
            "recording.js",
            "demo.js",
            "snap-data.js",
            "snap-ui.js",
            "holdout-data.js",
            "holdout-ui.js",
            "simulation.js",
        )
    )
    if "</script" in scripts.lower() or "</style" in css.lower():
        raise ValueError("Unsafe embedded content")
    html = html.replace(
        '<link rel="stylesheet" href="/demo.css">', f"<style>{css}</style>"
    )
    html = html.replace('<script src="/recording.js"></script>', "").replace(
        '<script src="/demo.js"></script>', f"<script>{scripts}</script>"
    )
    for tag in (
        '<link rel="stylesheet" href="/simulation.css">',
        '<script src="/holdout-data.js"></script>',
        '<script src="/holdout-ui.js"></script>',
        '<script src="/simulation.js"></script>',
        '<link rel="stylesheet" href="/snap.css">',
        '<script src="/snap-data.js"></script>',
        '<script src="/snap-ui.js"></script>',
        '<a id="openLive" href="/snap#prevent">Live mode ↗</a>',
    ):
        html = html.replace(tag, "")
    html = html.replace('<a href="/simulation">Swarm ↗</a>', "")
    html = html.replace('href="/"', 'href="#start"').replace(
        'href="/BlackBox-Demo.html" download', "hidden"
    )
    html = html.replace(
        "<head>",
        """<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; img-src data:; base-uri 'none'; form-action 'none'">""",
    )
    (WEB / "BlackBox-Demo.html").write_text(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Re-verify and extract the original recording",
    )
    build(parser.parse_args().refresh)
