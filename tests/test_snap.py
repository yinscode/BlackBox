"""Validate the live recording, input isolation and cached/live boundaries."""

import json
import threading
import unittest
from unittest.mock import Mock, patch

import requests

import server
import snap
import swarm


class SnapTest(unittest.TestCase):
    def test_request_scope(self):
        data = snap.payload("verify")
        self.assertEqual(len(data["questions"]), 97)
        self.assertEqual(len(data["state"].splitlines()), 6000)
        self.assertEqual(
            data["state"], swarm.prepare(6000, 32768, 37)[2]["full"]["text"]
        )
        for k in snap.BATCHES:
            body = snap.payload(k)
            for text in (
                '"verdict"',
                '"grade"',
                '"targets"',
                "SUBQ_API_KEY",
                "/Users/",
                "PRIVATE_MARKER",
            ):
                self.assertNotIn(text, json.dumps(body))
            if k != "verify":
                t = snap.proposal(k)
                history = body["state"].splitlines()
                self.assertEqual(len(history), t["event"] - 1)
                self.assertEqual(
                    [line for line in history if f"T{t['ticket']} " in line],
                    [history[t["before"] - 1]],
                )
                self.assertEqual(len(body["questions"]), 2)
        with self.assertRaises(ValueError):
            snap.payload("PRIVATE_MARKER")

    def test_cached_and_graded(self):
        with patch("snap.request") as send:
            for key in snap.BATCHES:
                record = snap.run(key)
                if key != "verify":
                    self.assertGreaterEqual(record["answers"]["option_1"], 0.5)
                    self.assertLess(record["answers"]["option_2"], 0.5)
            rows, m = snap.evaluate()
            self.assertEqual(len(rows), 97)
            self.assertEqual((m["savant"]["tp"], m["savant"]["fp"]), (87, 10))
            self.assertEqual((m["ticket"]["tp"], m["ticket"]["fp"]), (87, 2))
            self.assertEqual(
                (m["snap"]["tp"], m["snap"]["fp"], m["snap"]["correct_flagged"]),
                (84, 0, 3),
            )
            self.assertEqual(m["ticket_and_snap"], m["snap"])
            self.assertEqual(m["snap"]["recall"], 84 / 90)
            self.assertEqual(
                sum(r["correct"] and r["support"] >= 0.1 for r in rows), 87
            )
            self.assertEqual(
                sum(not r["correct"] and r["support"] >= 0.1 for r in rows), 0
            )
            js = (snap.ROOT / "web" / "snap-data.js").read_text()
            self.assertEqual(
                json.loads(js.removeprefix("const SNAP = ").strip().removesuffix(";")),
                snap.demo_data(),
            )
            send.assert_not_called()

    def test_transport(self):
        reply = Mock(status_code=200)
        reply.json.return_value = {
            "model": snap.MODEL,
            "answers": {
                "option_1": {"type": "noul", "noul": 0.5},
                "option_2": {"type": "noul", "noul": 0.02},
            },
            "usage": {"input_tokens": 890},
            "extra": "PRIVATE_MARKER",
        }
        with (
            patch("snap.api_key", return_value="key-fixture"),
            patch("snap.requests.Session.post", return_value=reply) as post,
        ):
            result = snap.request("api")
            self.assertNotIn("PRIVATE_MARKER", json.dumps(result))
            self.assertNotIn("key-fixture", json.dumps(result))
            self.assertEqual(post.call_args.args[0], snap.ENDPOINT)
            self.assertFalse(post.call_args.kwargs["allow_redirects"])
            self.assertEqual(post.call_args.kwargs["json"], snap.payload("api"))
        for answer in [
            {},
            {"option_1": 1.2, "option_2": 0},
            {"option_1": True, "option_2": 0},
            {"option_1": float("nan"), "option_2": 0.5},
        ]:
            with self.assertRaises(ValueError):
                snap.validate(snap.payload("api"), answer)

    def test_post_restricted(self):
        with (
            server.ThreadingHTTPServer(("127.0.0.1", 0), server.App) as app,
            patch("server.api_key", return_value="fixture"),
            patch("snap.request", return_value={"ok": True}) as send,
        ):
            threading.Thread(target=app.serve_forever, daemon=True).start()
            origin = f"http://127.0.0.1:{app.server_port}"
            path = origin + "/api/snap/prevent?kind="
            h = {"Origin": origin, "X-BlackBox": "synthetic"}
            try:
                for invalid in (
                    "verify",
                    "SECRET",
                    "api&prompt=x",
                    "api&kind=api",
                    "api&file=",
                ):
                    self.assertEqual(
                        requests.post(path + invalid, headers=h).status_code, 400
                    )
                self.assertEqual(
                    requests.post(path + "api", headers=h, data="PRIVATE").status_code,
                    400,
                )
                self.assertEqual(requests.post(path + "api").status_code, 403)
                send.assert_not_called()
                self.assertEqual(
                    requests.post(path + "api", headers=h).status_code, 200
                )
                send.assert_called_once_with("api")
            finally:
                app.shutdown()
