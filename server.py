"""Loopback-only BlackBox UI. No upload or custom-prompt endpoints."""

import argparse
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

import snap
import swarm
from benchmark import MODEL, ROOT, api_key, compare, preview, validate

guard = threading.Lock()
snap_lock = threading.Lock()
state = {"status": "idle"}
swarm_state = {"status": "idle"}
assets = {
    "/holdout-data.js":"holdout-data.js",
    "/holdout-ui.js":"holdout-ui.js",
    "/simulation": "simulation.html",
    "/simulation.js": "simulation.js",
    "/simulation.css": "simulation.css",
    "/snap": "demo.html",
    "/snap.css": "snap.css",
    "/snap-ui.js": "snap-ui.js",
    "/snap-data.js": "snap-data.js",
    "/live-snap.js": "live-snap.js",
    "/demo": "demo.html",
    "/demo.css": "demo.css",
    "/demo.js": "demo.js",
    "/recording.js": "recording.js",
    "/BlackBox-Demo.html": "BlackBox-Demo.html",
    "/swarm": "swarm.html",
    "/swarm.js": "swarm.js",
    "/swarm.css": "swarm.css",
    "/": "index.html",
    "/app.js": "app.js",
    "/style.css": "style.css",
    "/local": "local.html",
    "/local.js": "local.js",
    "/icon.svg": "icon.svg",
}


def options(query, is_swarm=False):
    q = parse_qs(query, strict_parsing=True, keep_blank_values=True)
    if is_swarm:
        fields = ("size", "budget", "seed")
        if set(q) != set(fields) or any(len(v) != 1 for v in q.values()):
            raise ValueError()
        opts = tuple(int(q[k][0]) for k in fields)
        swarm.validate(*opts)
        return opts
    if set(q) != {"size", "budget", "layout"} or any(len(v) != 1 for v in q.values()):
        raise ValueError()
    opts = (int(q["size"][0]), int(q["budget"][0]), q["layout"][0])
    validate(*opts)
    return opts


def work(opts, is_swarm=False):
    target = swarm_state if is_swarm else state
    compare_fn = swarm.compare if is_swarm else compare

    def progress(mode, item):
        with guard:
            target["active"] = mode
            if item:
                target["results"][mode] = item

    try:
        report = compare_fn(*opts, live=True, progress=progress)
        with guard:
            target.update(status="finished", active=None, report=report)
    except (OSError, LookupError, RuntimeError, ValueError):
        with guard:
            target.update(status="failed", active=None)


class App(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def valid_host(self):
        return self.headers.get("Host") in (
            f"127.0.0.1:{self.server.server_port}",
            f"localhost:{self.server.server_port}",
        )

    def reply(self, data, code=200, mime="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        if urlsplit(self.path).path == "/BlackBox-Demo.html":
            self.send_header(
                "Content-Disposition", 'attachment; filename="BlackBox-Demo.html"'
            )
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        connect = (
            "'none'"
            if urlsplit(self.path).path in ("/local", "/demo", "/BlackBox-Demo.html")
            else "'self'"
        )
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self'; connect-src "
            + connect
            + "; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
        )
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.valid_host():
            return self.reply({}, 403)
        p = urlsplit(self.path)
        if p.path in assets:
            fname = assets[p.path]
            mime = {
                "css": "text/css",
                "html": "text/html",
                "js": "text/javascript",
                "svg": "image/svg+xml",
            }[fname.split(".")[-1]]
            content = (ROOT / "web" / fname).read_bytes()
            if p.path == "/snap":
                content = content.replace(
                    b"</body>", b'<script src="/live-snap.js"></script></body>'
                )
            return self.reply(content, mime=mime)
        is_swarm = p.path.startswith("/api/swarm/")
        if p.path in ("/api/status", "/api/swarm/status"):
            target = swarm_state if is_swarm else state
            with guard:
                return self.reply(dict(target, ready=bool(api_key()), model=MODEL))
        if p.path in ("/api/preview", "/api/swarm/preview", "/api/swarm/inputs"):
            preview_fn = swarm.preview if is_swarm else preview
            if p.path == "/api/swarm/inputs":
                preview_fn = swarm.inputs
            try:
                return self.reply(preview_fn(*options(p.query, is_swarm)))
            except ValueError:
                return self.reply({"error": "Invalid preset"}, 400)
            except (OSError, LookupError, RuntimeError):
                return self.reply(
                    {
                        "error": "Cannot prepare tokenizer. Run python benchmark.py to check setup."
                    },
                    500,
                )
        self.reply({}, 404)

    def do_POST(self):
        origin = "http://" + self.headers.get("Host", "")
        if (
            not self.valid_host()
            or self.headers.get("Origin") != origin
            or self.headers.get("X-BlackBox") != "synthetic"
        ):
            return self.reply({}, 403)
        p = urlsplit(self.path)
        if (
            p.path not in ("/api/run", "/api/swarm/run", "/api/snap/prevent")
            or self.headers.get("Transfer-Encoding")
            or self.headers.get("Content-Length", "0") != "0"
        ):
            return self.reply({}, 400)
        if p.path == "/api/snap/prevent":
            if p.query not in {f"kind={k}" for k in snap.ACTIONS}:
                return self.reply({"error": "Unknown ticket preset."}, 400)
            if not api_key():
                return self.reply({"error": "Configure your SubQ key first."}, 409)
            if not snap_lock.acquire(blocking=False):
                return self.reply({"error": "Another Snap check is running."}, 409)
            try:
                result = snap.request(p.query.split("=")[1])
            except (
                RuntimeError,
                ValueError,
                OSError,
                KeyError,
                IndexError,
                TypeError,
                AttributeError,
            ):
                return self.reply(
                    {"error": "Snap did not return a valid response."}, 502
                )
            finally:
                snap_lock.release()
            return self.reply(result)
        try:
            is_swarm = p.path == "/api/swarm/run"
            target = swarm_state if is_swarm else state
            opts = options(p.query, is_swarm)
        except ValueError:
            return self.reply({}, 400)
        if not api_key():
            return self.reply({"error": "Set SUBQ_API_KEY in .env to run Savant."}, 409)
        with guard:
            if any(t.get("status") == "running" for t in (state, swarm_state)):
                return self.reply({"error": "A comparison is already running."}, 409)
            target.clear()
            target.update(status="running", active="recent", options=opts, results={})
        threading.Thread(target=work, args=(opts, is_swarm), daemon=True).start()
        self.reply({"status": "running"}, 202)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8731)
    port = ap.parse_args().port
    with ThreadingHTTPServer(("127.0.0.1", port), App) as srv:
        print(f"BlackBox · http://127.0.0.1:{srv.server_port}", flush=True)
        srv.serve_forever()
